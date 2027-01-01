import { median } from "./insights";
import type { ParkingObservation } from "./parking-analysis";

const dayMs = 86_400_000;
export type OtaWindow = 7 | 14 | 30;
export type OtaUpdate = {
  id: number;
  version: string;
  startAt: Date;
  endAt: Date | null;
};
export type OtaDrive = {
  id: number;
  startAt: Date;
  endAt: Date | null;
  from: string | null;
  to: string | null;
  outsideC: number | null;
  distanceKm: number | null;
  energyKwh: number | null;
};
type OtaChargeSample = {
  at: Date;
  level: number | null;
  kwh: number | null;
};
export type OtaCharge = {
  id: number;
  startAt: Date;
  endAt: Date | null;
  outsideC: number | null;
  samples: OtaChargeSample[];
};
export type OtaParking = ParkingObservation & { outsideC?: number | null };
export type OtaInput = {
  update: OtaUpdate;
  previous: OtaUpdate | null;
  next: OtaUpdate | null;
  drives: OtaDrive[];
  parking: OtaParking[];
  charges: OtaCharge[];
  now: Date;
  days: OtaWindow;
};

type Pair<T, D> = { before: T; after: T; data: D };
export type OtaMetric<T, D> = {
  beforeCount: number;
  afterCount: number;
  beforeMissing: number;
  afterMissing: number;
  beforeBoundary: number;
  afterBoundary: number;
  pairs: Pair<T, D>[];
  minimum: number;
  beforeValue: number | null;
  afterValue: number | null;
};

export function otaWindow(value: string | null | undefined): OtaWindow {
  return value === "7" ? 7 : value === "30" ? 30 : 14;
}

export function otaBounds(
  input: Pick<OtaInput, "update" | "previous" | "next" | "now" | "days">,
) {
  const start = input.update.startAt.getTime();
  const end = input.update.endAt?.getTime() ?? null;
  const beforeStart = Math.min(
    start,
    Math.max(
      start - input.days * dayMs,
      input.previous?.endAt?.getTime() ?? (input.previous ? start : -Infinity),
    ),
  );
  const afterEnd =
    end === null
      ? null
      : Math.max(
          end,
          Math.min(
            end + input.days * dayMs,
            input.next?.startAt.getTime() ?? Infinity,
            input.now.getTime(),
          ),
        );
  return {
    beforeStart: new Date(beforeStart),
    beforeEnd: new Date(start),
    afterStart: end === null ? null : new Date(end),
    afterEnd: afterEnd === null ? null : new Date(afterEnd),
    daysAfter:
      end === null ? 0 : Math.max(0, Math.floor((afterEnd! - end) / dayMs)),
  };
}

function match<T, D>(
  before: T[],
  after: T[],
  candidate: (a: T, b: T) => { score: number; data: D } | null,
): Pair<T, D>[] {
  const edges = before.map((a) =>
    after.flatMap((b, index) => {
      const edge = candidate(a, b);
      return edge
        ? [{ index, cost: Math.round(edge.score * 10000), data: edge.data }]
        : [];
    }),
  );
  const owners = new Array<number>(after.length).fill(-1);
  const partners = new Array<number>(before.length).fill(-1);
  const costs = new Array<number>(after.length).fill(0);
  while (true) {
    const queue: number[] = [];
    const distance = partners.map((partner, i) => {
      if (partner !== -1) return Infinity;
      queue.push(i);
      return 0;
    });
    const queued = partners.map((partner) => partner === -1);
    const prior = new Array<number>(after.length).fill(-1);
    const best = new Array<number>(after.length).fill(Infinity);
    let target = -1;
    for (let head = 0; head < queue.length; head++) {
      const source = queue[head]!;
      queued[source] = false;
      for (const { index, cost } of edges[source]!) {
        const total = distance[source]! + cost;
        if (partners[source] === index || total >= best[index]!) continue;
        prior[index] = source;
        best[index] = total;
        const owner = owners[index]!;
        if (owner === -1) {
          if (target === -1 || total < best[target]!) target = index;
        } else if (total - costs[index]! < distance[owner]!) {
          distance[owner] = total - costs[index]!;
          if (!queued[owner]) queue.push(owner);
          queued[owner] = true;
        }
      }
    }
    if (target === -1) break;
    while (target !== -1) {
      const source = prior[target]!;
      const old = partners[source]!;
      owners[target] = source;
      partners[source] = target;
      costs[target] = best[target]! - distance[source]!;
      target = old;
    }
  }
  return owners.flatMap((source, index) => {
    if (source < 0) return [];
    const edge = edges[source]!.find((item) => item.index === index)!;
    return [{ before: before[source]!, after: after[index]!, data: edge.data }];
  });
}

function tempDistance(
  a: { outsideC?: number | null },
  b: { outsideC?: number | null },
) {
  return a.outsideC != null &&
    b.outsideC != null &&
    Number.isFinite(a.outsideC) &&
    Number.isFinite(b.outsideC)
    ? Math.abs(a.outsideC - b.outsideC)
    : 1000;
}

function metric<T, D>(
  rawBefore: T[],
  rawAfter: T[],
  valid: (row: T) => boolean,
  minimum: number,
  candidate: (a: T, b: T) => { score: number; data: D } | null,
  value: (pairs: Pair<T, D>[], side: "before" | "after") => number | null,
): OtaMetric<T, D> {
  const before = rawBefore.filter(valid);
  const after = rawAfter.filter(valid);
  const pairs = match(before, after, candidate);
  return {
    beforeCount: rawBefore.length,
    afterCount: rawAfter.length,
    beforeMissing: rawBefore.length - before.length,
    afterMissing: rawAfter.length - after.length,
    beforeBoundary: 0,
    afterBoundary: 0,
    pairs,
    minimum,
    beforeValue: pairs.length >= minimum ? value(pairs, "before") : null,
    afterValue: pairs.length >= minimum ? value(pairs, "after") : null,
  };
}

function chargeInterval(a: OtaCharge, b: OtaCharge) {
  const endpoints = (row: OtaCharge) =>
    row.samples
      .filter(
        (s) =>
          s.level !== null &&
          s.level >= 0 &&
          s.level <= 100 &&
          Number.isInteger(s.level) &&
          s.kwh !== null &&
          Number.isFinite(s.kwh) &&
          Number.isFinite(s.at.getTime()),
      )
      .sort((x, y) => x.at.getTime() - y.at.getTime());
  const one = endpoints(a);
  const two = endpoints(b);
  const levels = [...new Set(one.map((s) => s.level!))]
    .filter((level) => two.some((s) => s.level === level))
    .sort((x, y) => x - y);
  const interval = (rows: OtaChargeSample[], low: number, high: number) => {
    const start = rows.findIndex((s) => s.level === low);
    const end = rows.findLastIndex((s) => s.level === high);
    if (start < 0 || end <= start) return null;
    const portion = rows.slice(start, end + 1);
    for (let i = 1; i < portion.length; i++) {
      const prior = portion[i - 1]!;
      const next = portion[i]!;
      const seconds = (next.at.getTime() - prior.at.getTime()) / 1000;
      if (
        seconds <= 0 ||
        seconds > 300 ||
        next.kwh! < prior.kwh! ||
        next.level! < prior.level!
      )
        return null;
    }
    const energy = portion.at(-1)!.kwh! - portion[0]!.kwh!;
    const hours =
      (portion.at(-1)!.at.getTime() - portion[0]!.at.getTime()) / 3_600_000;
    return energy > 0 && hours > 0 ? { energy, hours } : null;
  };
  let best: {
    low: number;
    high: number;
    before: { energy: number; hours: number };
    after: { energy: number; hours: number };
  } | null = null;
  for (const low of levels)
    for (const high of levels) {
      if (high - low < 5 || (best && high - low <= best.high - best.low))
        continue;
      const before = interval(one, low, high);
      const after = interval(two, low, high);
      if (before && after) best = { low, high, before, after };
    }
  return best;
}

export function otaComparison(input: OtaInput) {
  const bounds = otaBounds(input);
  const split = <T>(
    rows: T[],
    start: (r: T) => Date,
    end: (r: T) => Date | null,
  ) => {
    const beforeRaw = rows.filter(
      (row) =>
        start(row) >= bounds.beforeStart && start(row) < bounds.beforeEnd,
    );
    const afterRaw =
      bounds.afterStart && bounds.afterEnd
        ? rows.filter(
            (row) =>
              start(row) >= bounds.afterStart! && start(row) < bounds.afterEnd!,
          )
        : [];
    const before = beforeRaw.filter(
      (row) =>
        end(row) !== null &&
        end(row)! > start(row) &&
        end(row)! <= bounds.beforeEnd,
    );
    const after = afterRaw.filter(
      (row) =>
        end(row) !== null &&
        end(row)! > start(row) &&
        end(row)! <= bounds.afterEnd!,
    );
    return {
      before,
      after,
      beforeBoundary: beforeRaw.length - before.length,
      afterBoundary: afterRaw.length - after.length,
    };
  };
  const drives = split(
    input.drives,
    (row) => row.startAt,
    (row) => row.endAt,
  );
  const parking = split(
    input.parking,
    (row) => row.start,
    (row) => row.end,
  );
  const charges = split(
    input.charges,
    (row) => row.startAt,
    (row) => row.endAt,
  );
  const drive = metric(
    drives.before,
    drives.after,
    (r) =>
      !!r.from &&
      !!r.to &&
      r.outsideC !== null &&
      Number.isFinite(r.outsideC) &&
      r.distanceKm !== null &&
      Number.isFinite(r.distanceKm) &&
      r.distanceKm > 0 &&
      r.energyKwh !== null &&
      Number.isFinite(r.energyKwh) &&
      r.energyKwh >= 0,
    5,
    (a, b) =>
      a.from === b.from && a.to === b.to && tempDistance(a, b) <= 5
        ? { score: tempDistance(a, b), data: null }
        : null,
    (pairs, side) =>
      (pairs.reduce((sum, pair) => sum + pair[side].energyKwh!, 0) /
        pairs.reduce((sum, pair) => sum + pair[side].distanceKm!, 0)) *
      100,
  );
  const parkValid = (r: OtaParking) =>
    Number.isFinite(r.durationS) &&
    r.durationS > 0 &&
    Number.isFinite(r.startLevel) &&
    Number.isFinite(r.endLevel) &&
    r.startLevel >= 0 &&
    r.startLevel <= 100 &&
    r.endLevel >= 0 &&
    r.endLevel <= 100;
  const parkCandidate = (a: OtaParking, b: OtaParking) =>
    Math.abs(a.durationS - b.durationS) <=
    Math.min(a.durationS, b.durationS) * 0.2
      ? { score: tempDistance(a, b), data: null }
      : null;
  const drain = metric(
    parking.before,
    parking.after,
    parkValid,
    5,
    parkCandidate,
    (pairs, side) =>
      median(
        pairs.map(
          (p) =>
            ((p[side].startLevel - p[side].endLevel) * 86400) /
            p[side].durationS,
        ),
      ),
  );
  const asleep = metric(
    parking.before,
    parking.after,
    (r) =>
      parkValid(r) &&
      [r.asleepS, r.offlineS, r.onlineS].every(
        (n) => Number.isFinite(n) && n >= 0,
      ) &&
      Math.abs(r.asleepS + r.offlineS + r.onlineS - r.durationS) <= 1,
    5,
    parkCandidate,
    (pairs, side) =>
      (pairs.reduce((sum, p) => sum + p[side].asleepS, 0) /
        pairs.reduce((sum, p) => sum + p[side].durationS, 0)) *
      100,
  );
  const charging = metric(
    charges.before,
    charges.after,
    (r) => r.samples.length >= 2,
    3,
    (a, b) => {
      const data = chargeInterval(a, b);
      return data ? { score: tempDistance(a, b), data } : null;
    },
    (pairs, side) =>
      pairs.reduce((sum, p) => sum + p.data[side].energy, 0) /
      pairs.reduce((sum, p) => sum + p.data[side].hours, 0),
  );
  const withBoundaries = <T, D>(
    result: OtaMetric<T, D>,
    group: { beforeBoundary: number; afterBoundary: number },
  ) => ({
    ...result,
    beforeCount: result.beforeCount + group.beforeBoundary,
    afterCount: result.afterCount + group.afterBoundary,
    beforeBoundary: group.beforeBoundary,
    afterBoundary: group.afterBoundary,
  });
  return {
    bounds,
    drive: withBoundaries(drive, drives),
    drain: withBoundaries(drain, parking),
    asleep: withBoundaries(asleep, parking),
    charging: withBoundaries(charging, charges),
  };
}
