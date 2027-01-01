export type ParkingObservation = {
  start: Date;
  end: Date;
  durationS: number;
  startLevel: number;
  endLevel: number;
  asleepS: number;
  offlineS: number;
  onlineS: number;
  outsideC?: number | null;
};

export type SentryObservation = {
  kind: "locked" | "sentry";
  value: boolean;
  at: number;
};

type ParkingSession = ParkingObservation & {
  levelLost: number;
  levelPerDay: number;
  comparisonLevelPerDay: number | null;
  unknownS: number;
  sentryEvents: { at: Date; value: boolean }[];
};

export type ParkingAnalysis = {
  status: "ready" | "insufficient-history";
  sampleCount: number;
  baselineLevelPerDay: number | null;
  latest: ParkingSession | null;
  flagged: ParkingSession[];
};

const dayMs = 86_400_000;
const minimumBaseline = 5;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function sessionOf(
  row: ParkingObservation,
  events: SentryObservation[],
): Omit<ParkingSession, "comparisonLevelPerDay"> | null {
  const start = new Date(row.start);
  const end = new Date(row.end);
  const elapsed = (end.getTime() - start.getTime()) / 1000;
  if (
    !Number.isFinite(elapsed) ||
    elapsed < 6 * 3600 ||
    elapsed > 7 * 86_400 ||
    !Number.isFinite(row.durationS) ||
    Math.abs(row.durationS - elapsed) > 1 ||
    !Number.isFinite(row.startLevel) ||
    !Number.isFinite(row.endLevel) ||
    row.startLevel < 0 ||
    row.startLevel > 100 ||
    row.endLevel < 0 ||
    row.endLevel > 100
  )
    return null;
  const values = [row.asleepS, row.offlineS, row.onlineS];
  const validStates =
    values.every((value) => Number.isFinite(value) && value >= 0) &&
    values.reduce((sum, value) => sum + value, 0) <= elapsed + 1;
  const [asleepS, offlineS, onlineS] = validStates ? values : [0, 0, 0];
  const levelLost = row.startLevel - row.endLevel;
  return {
    start,
    end,
    durationS: elapsed,
    startLevel: row.startLevel,
    endLevel: row.endLevel,
    asleepS,
    offlineS,
    onlineS,
    unknownS: Math.max(0, elapsed - asleepS - offlineS - onlineS),
    levelLost,
    levelPerDay: (levelLost * 86_400) / elapsed,
    sentryEvents: events
      .filter(
        (event) =>
          event.kind === "sentry" &&
          Number.isFinite(event.at) &&
          event.at >= start.getTime() &&
          event.at <= end.getTime(),
      )
      .sort((a, b) => a.at - b.at)
      .map((event) => ({ at: new Date(event.at), value: event.value })),
  };
}

export function parkingAnalysis(
  observations: ParkingObservation[],
  options: { now: Date; sentryEvents?: SentryObservation[] },
): ParkingAnalysis {
  const now = options.now.getTime();
  const sessions = observations
    .map((row) => sessionOf(row, options.sentryEvents ?? []))
    .filter(
      (row): row is Omit<ParkingSession, "comparisonLevelPerDay"> =>
        row !== null &&
        Number.isFinite(now) &&
        row.start.getTime() >= now - 90 * dayMs &&
        row.end.getTime() <= now,
    )
    .sort(
      (a, b) =>
        b.end.getTime() - a.end.getTime() ||
        b.start.getTime() - a.start.getTime(),
    );
  const historical = sessions.slice(1).filter((row) => row.levelLost >= 0);
  const baselineLevelPerDay =
    historical.length >= minimumBaseline
      ? median(historical.map((row) => row.levelPerDay))
      : null;
  const rates = sessions
    .map((row, index) => ({ index, rate: row.levelPerDay }))
    .filter(({ rate }) => rate >= 0)
    .sort((a, b) => a.rate - b.rate);
  const ranks = new Map(rates.map((row, index) => [row.index, index]));
  const baselineWithout = (index: number): number | null => {
    const rank = ranks.get(index);
    const count = rates.length - (rank === undefined ? 0 : 1);
    if (count < minimumBaseline) return null;
    const at = (position: number) =>
      rates[position + (rank !== undefined && position >= rank ? 1 : 0)].rate;
    const middle = Math.floor(count / 2);
    return count % 2 ? at(middle) : (at(middle - 1) + at(middle)) / 2;
  };
  const compared = sessions.map((row, index) => ({
    ...row,
    comparisonLevelPerDay: baselineWithout(index),
  }));
  const flagged = compared
    .filter((row) => {
      if (row.durationS < 12 * 3600 || row.levelLost < 2) return false;
      const baseline = row.comparisonLevelPerDay;
      return (
        baseline !== null &&
        row.levelPerDay > Math.max(baseline * 2, baseline + 2)
      );
    })
    .slice(0, 5);
  return {
    status: baselineLevelPerDay === null ? "insufficient-history" : "ready",
    sampleCount: historical.length,
    baselineLevelPerDay,
    latest: compared[0] ?? null,
    flagged,
  };
}
