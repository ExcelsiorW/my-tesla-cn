import { defaultCommuteWindow } from "../../../shared/commute-window";
import type { Formatter } from "../format";
import { clockText, localParts } from "../date-format";
import {
  analyzeCommute,
  commuteStart,
  minimumCommuteSamples,
  type CommuteBattery,
  type CommuteDrive,
} from "../commute";
import type { CommutePage, CommuteSection, CommuteSettings } from "./contract";
import { spokenLabel } from "./spoken";

function comparisonDates(now: Date, days: number, f: Formatter) {
  if (days === 1) return f.date(now);
  const start = commuteStart(now, f.timeZone, days);
  const from = localParts(start, f.timeZone).year;
  const to = localParts(now, f.timeZone).year;
  function label(date: Date, year: number) {
    const short = f.date(date);
    const { dateOrder } = f.style;
    if (from === to || dateOrder === "iso") return short;
    if (f.language === "zh-CN")
      return dateOrder === "day-month"
        ? `${short}/${year}`
        : `${year}年${short}`;
    return dateOrder === "day-month" ? `${short} ${year}` : `${short}, ${year}`;
  }
  return label(start, from) + " – " + label(now, to);
}

export function commutePage(
  routes: CommutePage["routes"],
  settings: CommuteSettings | null,
  drives: CommuteDrive[],
  battery: CommuteBattery,
  now: Date,
  f: Formatter,
  days = defaultCommuteWindow,
): CommutePage {
  const { t } = f;
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
    (day) => t(day),
  );
  const stamp = (at: Date) => f.date(at) + " " + f.clock(at);
  const page: CommutePage = {
    sampleNote: t(
      "Only valid data is shown. Outbound and return trips are grouped separately. Each group needs at least {0} drives, and energy figures need at least {0} valid readings.",
      minimumCommuteSamples,
    ),
    settings,
    routes,
    weekdays,
    updated: t("Updated {0}", stamp(now)) + " · " + f.timeZone,
    sections: [],
    drives: [],
  };
  if (!settings) return page;
  const result = analyzeCommute(
    drives,
    settings,
    battery,
    now,
    f.timeZone,
    days,
  );
  const range = days === 1 ? t("Today") : t("Last {0} days", days);
  const dates = comparisonDates(now, days, f);
  const details: CommuteSection[] = [];
  const { outbound, inbound, available, cost, trips, stale } = result;
  const row = (title: string, value: string, detail: string) => ({
    title,
    value,
    detail,
    label: spokenLabel([title, value, detail], f.language),
  });
  const { reading, capacity } = battery;
  const count = (n: number) => t("{0} drives", n);
  const energy = (s: typeof outbound) =>
    row(
      s === outbound ? t("Outbound") : t("Return trip"),
      f.energy(s.kwh),
      t("{0} energy readings · {1}", s.energyCount, count(s.count)),
    );
  if (trips !== null && reading) {
    page.sections.push({
      kind: "roundTrips",
      title: t("Full round trips") + " · " + range,
      note: t("Excludes parking, detours and charging along the way."),
      rows: [
        row(
          t("Available round trips"),
          trips === 0 ? t("Less than 1") : String(trips),
          t(
            "{0} available · {1} per round trip",
            f.energy(available),
            f.energy(cost),
          ),
        ),
        row(
          t("Usable battery"),
          `${reading.level}%`,
          [
            stamp(reading.at),
            f.energy(capacity),
            t("Reserve {0}%", settings.reserve),
          ].join(" · "),
        ),
        energy(outbound),
        energy(inbound),
      ],
    });
  } else if (cost !== null) {
    page.sampleNote = [
      page.sampleNote,
      !capacity && t("No usable capacity estimate."),
      !reading && t("No usable battery level."),
      stale && t("Battery reading is over 24 hours old."),
    ]
      .filter(Boolean)
      .join(" ");
  }
  const time = (slot: number, extra = 0) =>
    clockText(
      {
        year: 0,
        month: 0,
        day: 0,
        weekday: 0,
        hour: Math.floor(slot / 4),
        minute: (slot % 4) * 15 + extra,
      },
      f.style,
    );
  const interval = (slot: number) => time(slot) + "–" + time(slot, 14);
  type Stats = (typeof outbound.slots)[number];
  const duration = (title: string, s: Stats) =>
    row(
      title,
      count(s.count),
      t("Median {0} · P90 {1}", f.duration(s.median), f.duration(s.p90)),
    );
  const hasSamples = (s: { count: number }) => s.count >= minimumCommuteSamples;
  const routeRow = (s: Omit<Stats, "key">, title: string) => {
    const details = [f.duration(s.median)];
    if (s.energyCount >= minimumCommuteSamples) {
      details.push(
        f.energy(s.kwh),
        f.efficiency(s.efficiency),
        t("{0} energy readings", s.energyCount),
      );
    }
    if (s.temperature !== null) details.push(f.temperature(s.temperature));
    return row(title, count(s.count), details.join(" · "));
  };
  function direction(name: string, stats: typeof outbound) {
    const { ranked, comparisons } = stats;
    const slots = stats.slots.filter(hasSamples);
    const weekdaysBySlot = stats.weekdays.filter(hasSamples);
    const variants = stats.variants.filter(hasSamples);
    const seasons = stats.seasons.filter(hasSamples);
    const months = stats.months.filter(hasSamples);
    const depart: CommuteSection = {
      title: t("{0} · departure times", name),
      note: t(
        "{0}. P90 covers 9 out of 10 drives. Traffic can vary.",
        count(slots.reduce((sum, group) => sum + group.count, 0)),
      ),
      rows: [],
    };
    if (ranked.length > 1)
      depart.rows.push(
        row(
          t("Shortest median drive"),
          interval(ranked[0].key),
          f.duration(ranked[0].median),
        ),
      );
    for (const { early, late, saved } of comparisons) {
      depart.rows.push(
        row(
          t("{0} vs {1}", time(early), time(late)),
          saved === 0
            ? t("Same median")
            : saved > 0
              ? t("{0} shorter", f.duration(saved))
              : t("{0} longer", f.duration(-saved)),
          t("Leaving 15 minutes earlier · median journey time"),
        ),
      );
    }
    for (const s of slots) depart.rows.push(duration(interval(s.key), s));
    if (depart.rows.length) page.sections.push(depart);
    if (weekdaysBySlot.length)
      details.push({
        title: t("{0} · weekdays", name),
        note: t("Compare the same departure time across weekdays."),
        rows: weekdaysBySlot.map((s) =>
          duration(
            interval(Math.floor(s.key / 7)) + " · " + weekdays[s.key % 7],
            s,
          ),
        ),
      });
    const note = t(
      "Median drive time, with energy per drive, overall consumption and median outside temperature when available.",
    );
    if (variants.length)
      details.push({
        title: t("{0} · confirmed routes", name),
        note,
        rows: variants.map((s) => routeRow(s, t("Route {0}", s.key))),
      });
    if (seasons.length > 1) {
      const monthNames = new Intl.DateTimeFormat(f.language, {
        month: "short",
        timeZone: "UTC",
      });
      const month = (index: number) =>
        monthNames.format(new Date(Date.UTC(2026, index, 1)));
      details.push({
        title: name + " · " + t("Seasons"),
        note,
        rows: seasons.map((s) =>
          routeRow(s, month(s.key * 3 - 1) + "–" + month(s.key * 3 + 1)),
        ),
      });
    }
    if (months.length)
      details.push({
        title: t("{0} · by month", name),
        note,
        rows: months.map((s) => routeRow(s, s.key)),
      });
  }
  direction(t("Outbound"), outbound);
  direction(t("Return trip"), inbound);
  page.comparison = {
    days,
    label: range + " · " + dates,
    primaryCount: page.sections.length || details.length,
  };
  page.sections.push(...details);
  if (!page.sections.length)
    page.sampleNote +=
      " " +
      (days === 365
        ? t("No groups qualify in this period.")
        : t("No groups qualify in this period. Try a longer range."));
  page.drives = result.drives.map((d) => {
    const title = [
      stamp(d.start),
      d.direction === "outbound" ? t("Outbound") : t("Return trip"),
      f.distance(d.km),
      f.duration(d.minutes),
    ].join(" · ");
    return { id: d.id, title, label: spokenLabel([title], f.language) };
  });
  return page;
}
