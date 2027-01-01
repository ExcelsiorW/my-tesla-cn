import type { BriefingPeriod } from "./app/contract";
import {
  dayWindow,
  localDayKey,
  parseDayKey,
  sameLocalClock,
  shiftDayKey,
} from "./insights";
import type { Preferences } from "./preferences";

export type ReportWindow = {
  start: Date;
  end: Date;
  cutoff: Date;
};

function firstOfMonth(day: string, shift = 0) {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + shift, 1))
    .toISOString()
    .slice(0, 10);
}

const earliest = "2008-01-01";

export function briefingPeriod(
  now: Date,
  zone: string,
  weekStart: Preferences["weekStart"],
  periodInput?: string,
  dayInput?: string,
) {
  const period: BriefingPeriod =
    periodInput === "month" || periodInput === "week" ? periodInput : "day";
  const today = localDayKey(now, zone);
  const parsed = parseDayKey(dayInput);
  const day = parsed && parsed >= earliest && parsed <= today ? parsed : today;
  const weekday = new Date(day).getUTCDay();
  const first =
    period === "month"
      ? firstOfMonth(day)
      : period === "week"
        ? shiftDayKey(day, -((weekday + (weekStart === "sunday" ? 0 : 6)) % 7))
        : day;
  const step = (key: string, direction: number) =>
    period === "month"
      ? firstOfMonth(key, direction)
      : shiftDayKey(key, direction * (period === "week" ? 7 : 1));
  const next = step(first, 1);
  const previous = step(first, -1);
  const ongoing = today < next;
  const elapsedDays = (Date.parse(today) - Date.parse(first)) / 86400000;
  function window(key: string): ReportWindow {
    const start = dayWindow(key, zone).start;
    const end = dayWindow(step(key, 1), zone).start;
    if (!ongoing) return { start, end, cutoff: now };
    if (key === first) return { start, end: now, cutoff: now };
    const match = sameLocalClock(shiftDayKey(key, elapsedDays), zone, now);
    const cutoff = match < end ? match : end;
    return { start, end: cutoff, cutoff };
  }
  return {
    period,
    first,
    ongoing,
    last: ongoing ? today : shiftDayKey(next, -1),
    previous:
      first <= earliest ? null : previous < earliest ? earliest : previous,
    next: ongoing ? null : next,
    current: window(first),
    prior: window(previous),
    yearAgo: period === "month" ? window(firstOfMonth(first, -12)) : null,
  };
}

export type BriefingDates = ReturnType<typeof briefingPeriod>;
