import { defaultCommuteWindow } from "../../shared/commute-window";
import type { CommuteSettings } from "./app/contract";
import { localParts } from "./date-format";
import { dayWindow, localDayKey, median, shiftDayKey } from "./insights";

export const minimumCommuteSamples = 5;

export type CommuteDrive = {
  id: number;
  start: Date;
  end: Date;
  direction: "outbound" | "return";
  km: number;
  minutes: number;
  kwh: number | null;
  temperature: number | null;
};

export type CommuteBattery = {
  capacity: number | null;
  reading: { level: number; at: Date } | null;
};

function id(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 2147483647
  );
}

export function parseCommute(value: unknown): CommuteSettings | null {
  if (!value || typeof value !== "object") return null;
  const { driveId, days, reserve, variants } =
    value as Partial<CommuteSettings>;
  if (
    !id(driveId) ||
    !Array.isArray(days) ||
    !days.length ||
    days.length > 7 ||
    !days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) ||
    new Set(days).size !== days.length ||
    typeof reserve !== "number" ||
    ![0, 10, 20].includes(reserve) ||
    !Array.isArray(variants) ||
    variants.length > 100 ||
    !variants.every(
      (v) => v && id(v.id) && (v.route === "A" || v.route === "B"),
    ) ||
    new Set(variants.map((v) => v.id)).size !== variants.length
  )
    return null;
  return {
    driveId,
    days,
    reserve,
    variants: variants.map(({ id, route }) => ({ id, route })),
  };
}

export function compactCommute(settings: CommuteSettings) {
  return {
    ...settings,
    variants: settings.variants.map(({ id, route }) =>
      route === "A" ? id : -id,
    ),
  };
}

export function expandCommute(value: unknown) {
  if (
    !value ||
    typeof value !== "object" ||
    !("variants" in value) ||
    !Array.isArray(value.variants)
  )
    return null;
  const variants = value.variants.map((n) =>
    typeof n === "number"
      ? { id: Math.abs(n), route: n > 0 ? "A" : "B" }
      : null,
  );
  return parseCommute({ ...value, variants });
}

export function commuteStart(now: Date, zone: string, days: number) {
  return dayWindow(shiftDayKey(localDayKey(now, zone), 1 - days), zone).start;
}

export function commuteDays(
  drives: CommuteDrive[],
  days: number[],
  zone: string,
) {
  return drives.flatMap((d) => {
    const { year, month, weekday, hour, minute } = localParts(d.start, zone);
    if (!days.includes(weekday)) return [];
    return [
      {
        ...d,
        weekday,
        season: Math.floor((month % 12) / 3),
        month: `${year}-${String(month).padStart(2, "0")}`,
        slot: hour * 4 + Math.floor(minute / 15),
      },
    ];
  });
}

function summary(drives: CommuteDrive[]) {
  const minutes = drives.map((d) => d.minutes).sort((a, b) => a - b);
  const energy = drives.flatMap((d) =>
    d.kwh === null ? [] : [{ km: d.km, kwh: d.kwh }],
  );
  const km = energy.reduce((s, d) => s + d.km, 0);
  return {
    count: drives.length,
    median: median(minutes),
    p90: minutes[Math.ceil(minutes.length * 0.9) - 1] ?? null,
    temperature: median(drives.flatMap((d) => d.temperature ?? [])),
    energyCount: energy.length,
    kwh: median(energy.map((d) => d.kwh)),
    efficiency:
      km > 0 ? (energy.reduce((s, d) => s + d.kwh, 0) * 1000) / km : null,
  };
}

type LocalDrive = ReturnType<typeof commuteDays>[number];
function groups<T extends string | number>(
  drives: LocalDrive[],
  key: (d: LocalDrive) => T,
) {
  const grouped = new Map<T, LocalDrive[]>();
  for (const d of drives) {
    const id = key(d);
    const group = grouped.get(id);
    if (group) group.push(d);
    else grouped.set(id, [d]);
  }
  return Array.from(grouped, ([key, list]) => ({ key, ...summary(list) }));
}

function directionStats(
  recent: LocalDrive[],
  variants: CommuteSettings["variants"],
) {
  const slots = groups(recent, (d) => d.slot).sort((a, b) => a.key - b.key);
  const ranked = slots
    .filter((x) => x.count >= minimumCommuteSamples)
    .sort((a, b) => a.median! - b.median!);
  const comparisons = slots.flatMap((slot) => {
    if (slot.count < minimumCommuteSamples) return [];
    const earlier = ranked.find((x) => x.key === (slot.key + 95) % 96);
    return earlier
      ? [
          {
            early: earlier.key,
            late: slot.key,
            saved: slot.median! - earlier.median!,
          },
        ]
      : [];
  });
  const routes = new Map(variants.map((v) => [v.id, v.route]));
  return {
    ...summary(recent),
    slots,
    ranked,
    comparisons,
    weekdays: groups(recent, (d) => d.slot * 7 + d.weekday).sort(
      (a, b) => a.key - b.key,
    ),
    seasons: groups(recent, (d) => d.season).sort((a, b) => a.key - b.key),
    months: groups(recent, (d) => d.month).sort((a, b) =>
      b.key.localeCompare(a.key),
    ),
    variants: groups(
      recent.filter((d) => routes.has(d.id)),
      (d) => routes.get(d.id)!,
    ).sort((a, b) => a.key.localeCompare(b.key)),
  };
}

export function analyzeCommute(
  drives: CommuteDrive[],
  settings: CommuteSettings,
  battery: CommuteBattery,
  now: Date,
  zone: string,
  days = defaultCommuteWindow,
) {
  const since = commuteStart(now, zone, days);
  const labelStart = commuteStart(now, zone, 60);
  const completed = drives.filter((d) => d.end <= now && d.end > d.start);
  const all = commuteDays(
    completed.filter((d) => d.start >= since),
    settings.days,
    zone,
  );
  const outbound = directionStats(
    all.filter((d) => d.direction === "outbound"),
    settings.variants,
  );
  const inbound = directionStats(
    all.filter((d) => d.direction === "return"),
    settings.variants,
  );
  const { capacity, reading } = battery;
  const stale =
    reading &&
    (reading.at > now || now.getTime() - reading.at.getTime() > 86400000);
  const available =
    reading && !stale && capacity && capacity > 0
      ? (Math.max(0, reading.level - settings.reserve) * capacity) / 100
      : null;
  const cost =
    outbound.energyCount >= minimumCommuteSamples &&
    inbound.energyCount >= minimumCommuteSamples &&
    outbound.kwh !== null &&
    inbound.kwh !== null
      ? outbound.kwh + inbound.kwh
      : null;
  const trips =
    available !== null && cost && cost > 0
      ? Math.floor((available / cost) * (1 + Number.EPSILON * 4))
      : null;
  return {
    outbound,
    inbound,
    available,
    cost,
    trips,
    stale,
    drives: completed
      .filter((d) => d.start >= labelStart)
      .sort((a, b) => b.start.getTime() - a.start.getTime())
      .slice(0, 100),
  };
}
