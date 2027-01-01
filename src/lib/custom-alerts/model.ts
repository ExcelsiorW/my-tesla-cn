import type { ParkingObservation } from "../parking-analysis";

const alertKinds = ["parking", "commute", "charging", "connection"] as const;
type AlertKind = (typeof alertKinds)[number];
export type AlertRule = {
  id: string;
  carId: number;
  kind: AlertKind;
  enabled: boolean;
  enabledAt: string | null;
  deviceIds: string[];
  quietStart: string | null;
  quietEnd: string | null;
  cooldownMinutes: number;
  parkingMode: "historical" | "threshold";
  parkingHours: number;
  parkingLoss: number;
};
export type AlertEvent = {
  key: string;
  kind: AlertKind;
  occurredAt: string;
  detectedAt: string;
  detail: string;
  day: string | null;
  driveId: number | null;
};
export type AlertHistory = AlertEvent & {
  ruleId: string;
  deviceId: string;
  status:
    | "pending"
    | "attempting"
    | "sent"
    | "failed"
    | "covered"
    | "recovered"
    | "cooldown";
};
export type CommuteEnergy = {
  id: number;
  start: Date;
  end: Date;
  direction: "outbound" | "return";
  kwh: number;
};

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const hourMs = 3_600_000;
const dayMs = 24 * hourMs;

export function parseRule(
  input: unknown,
  carId: number,
  id: string,
): AlertRule | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const value = input as Record<string, unknown>;
  if (
    !alertKinds.includes(value.kind as AlertKind) ||
    typeof value.enabled !== "boolean"
  )
    return null;
  if (
    !Array.isArray(value.deviceIds) ||
    value.deviceIds.length > 32 ||
    !value.deviceIds.every(
      (entry) => typeof entry === "string" && idPattern.test(entry),
    )
  )
    return null;
  if (value.enabled && !value.deviceIds.length) return null;
  const validTime = (entry: unknown) =>
    entry === null || (typeof entry === "string" && timePattern.test(entry));
  if (
    !validTime(value.quietStart) ||
    !validTime(value.quietEnd) ||
    (value.quietStart === null) !== (value.quietEnd === null) ||
    (value.quietStart !== null && value.quietStart === value.quietEnd)
  )
    return null;
  const bounded = (entry: unknown, min: number, max: number) =>
    typeof entry === "number" &&
    Number.isFinite(entry) &&
    entry >= min &&
    entry <= max;
  if (
    !bounded(value.cooldownMinutes, 0, 10_080) ||
    !Number.isInteger(value.cooldownMinutes) ||
    !bounded(value.parkingHours, 6, 168) ||
    !bounded(value.parkingLoss, 0.1, 100)
  )
    return null;
  if (value.parkingMode !== "historical" && value.parkingMode !== "threshold")
    return null;
  return {
    id,
    carId,
    kind: value.kind as AlertKind,
    enabled: value.enabled,
    enabledAt: null,
    deviceIds: [...new Set(value.deviceIds as string[])],
    quietStart: value.quietStart as string | null,
    quietEnd: value.quietEnd as string | null,
    cooldownMinutes: value.cooldownMinutes as number,
    parkingMode: value.parkingMode,
    parkingHours: value.parkingHours as number,
    parkingLoss: value.parkingLoss as number,
  };
}

export function ruleEnabledAt(
  previous: AlertRule | undefined,
  rule: AlertRule,
  now: Date,
): string | null {
  if (!rule.enabled) return null;
  const changed =
    previous &&
    (previous.kind !== rule.kind ||
      (rule.kind === "parking" &&
        (previous.parkingMode !== rule.parkingMode ||
          (rule.parkingMode === "threshold" &&
            (previous.parkingHours !== rule.parkingHours ||
              previous.parkingLoss !== rule.parkingLoss)))));
  return previous?.enabled && previous.enabledAt && !changed
    ? previous.enabledAt
    : now.toISOString();
}

export function quietNow(
  rule: Pick<AlertRule, "quietStart" | "quietEnd">,
  now: Date,
  timeZone: string,
): boolean {
  if (!rule.quietStart || !rule.quietEnd) return false;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const number = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  const current = number("hour") * 60 + number("minute");
  const minutes = (time: string) =>
    Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const start = minutes(rule.quietStart),
    end = minutes(rule.quietEnd);
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
}

function localDay(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: string) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function parkingMatches(
  rule: AlertRule,
  rows: ParkingObservation[],
  now: Date,
  timeZone: string,
): { events: AlertEvent[]; insufficient: boolean } {
  const sessions = rows
    .flatMap((row) => {
      const start = new Date(row.start),
        end = new Date(row.end);
      const elapsed = (end.getTime() - start.getTime()) / 1000;
      if (
        !Number.isFinite(elapsed) ||
        elapsed < 6 * 3600 ||
        elapsed > 7 * 86_400 ||
        Math.abs(row.durationS - elapsed) > 1 ||
        !Number.isFinite(row.durationS) ||
        !Number.isFinite(row.startLevel) ||
        !Number.isFinite(row.endLevel) ||
        row.startLevel < 0 ||
        row.startLevel > 100 ||
        row.endLevel < 0 ||
        row.endLevel > 100 ||
        end.getTime() > now.getTime()
      )
        return [];
      const loss = row.startLevel - row.endLevel;
      return [
        {
          start,
          end,
          elapsed,
          loss,
          rate: (loss * 86_400) / elapsed,
          startLevel: row.startLevel,
          endLevel: row.endLevel,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.end.getTime() - b.end.getTime() ||
        a.start.getTime() - b.start.getTime(),
    );
  const events: AlertEvent[] = [];
  let insufficient = false;
  for (let index = 0; index < sessions.length; index++) {
    const current = sessions[index];
    const prior = sessions
      .slice(0, index)
      .filter(
        (row) =>
          row.loss >= 0 &&
          row.start.getTime() >= current.end.getTime() - 90 * dayMs,
      )
      .map((row) => row.rate)
      .sort((a, b) => a - b);
    const middle = Math.floor(prior.length / 2);
    const baseline =
      prior.length < 5
        ? null
        : prior.length % 2
          ? prior[middle]
          : (prior[middle - 1] + prior[middle]) / 2;
    if (index === sessions.length - 1)
      insufficient = rule.parkingMode === "historical" && baseline === null;
    const match =
      rule.parkingMode === "threshold"
        ? current.elapsed >= rule.parkingHours * 3600 &&
          current.loss >= rule.parkingLoss
        : current.elapsed >= 12 * 3600 &&
          current.loss >= 2 &&
          baseline !== null &&
          current.rate > Math.max(baseline * 2, baseline + 2);
    if (!match) continue;
    events.push({
      key: `parking:${current.start.toISOString()}`,
      kind: "parking",
      occurredAt: current.end.toISOString(),
      detectedAt: now.toISOString(),
      detail: `${Math.round((current.elapsed / 3600) * 10) / 10} h · ${current.startLevel}% → ${current.endLevel}%`,
      day: localDay(current.end, timeZone),
      driveId: null,
    });
  }
  return {
    events,
    insufficient:
      insufficient ||
      (rule.parkingMode === "historical" && sessions.length === 0),
  };
}

export function commuteMatches(
  rows: CommuteEnergy[],
  now: Date,
  timeZone: string,
): AlertEvent[] {
  const result: AlertEvent[] = [];
  for (const direction of ["outbound", "return"] as const) {
    const entries = rows
      .filter(
        (row) =>
          row.direction === direction &&
          Number.isFinite(row.kwh) &&
          row.kwh > 0 &&
          Number.isFinite(new Date(row.end).getTime()) &&
          new Date(row.end).getTime() <= now.getTime(),
      )
      .sort((a, b) => new Date(a.end).getTime() - new Date(b.end).getTime());
    for (let end = 12; end < entries.length; end++) {
      const prior = entries
        .slice(0, end - 2)
        .map((row) => row.kwh)
        .sort((a, b) => a - b);
      const middle = Math.floor(prior.length / 2);
      const median =
        prior.length % 2
          ? prior[middle]
          : (prior[middle - 1] + prior[middle]) / 2;
      const latest = entries.slice(end - 2, end + 1);
      if (!latest.every((row) => row.kwh > median * 1.3)) continue;
      const row = entries[end],
        at = new Date(row.end);
      result.push({
        key: `commute:${direction}:${row.id}`,
        kind: "commute",
        occurredAt: at.toISOString(),
        detectedAt: now.toISOString(),
        detail: `${latest.map((item) => `${Math.round(item.kwh * 10) / 10} kWh`).join(", ")} · ${Math.round(median * 10) / 10} kWh`,
        day: localDay(at, timeZone),
        driveId: row.id,
      });
    }
  }
  return result.sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
}

export function previewEvents(
  rule: AlertRule,
  events: AlertEvent[],
  now: Date,
  timeZone: string,
): { events: AlertEvent[]; notifications: number } {
  const recent = events.filter(
    (event) =>
      new Date(event.occurredAt).getTime() >= now.getTime() - 30 * dayMs,
  );
  let last = -Infinity,
    notifications = 0;
  for (const event of recent) {
    const at = new Date(event.occurredAt);
    if (
      at.getTime() - last < rule.cooldownMinutes * 60_000 ||
      quietNow(rule, at, timeZone)
    )
      continue;
    last = at.getTime();
    notifications++;
  }
  return {
    events: recent,
    notifications: notifications * rule.deviceIds.length,
  };
}
