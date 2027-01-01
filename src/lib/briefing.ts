import type { BriefingCard, BriefingPage } from "./app/contract";
import type { BriefingDates } from "./briefing-period";
import type { BriefingDay } from "./briefing-sql";
import type { DayRecords } from "./timeline-data";
import type { Formatter } from "./format";

export function reportTotals(days: BriefingDay[]) {
  const sum = (pick: (row: BriefingDay) => number) =>
    days.reduce((total, row) => total + pick(row), 0);
  const measuredKm = sum((d) => d.measuredKm);
  const used = measuredKm > 0 ? sum((d) => d.used ?? 0) : null;
  const priced = sum((d) => d.priced);
  const km = sum((d) => d.km);
  return {
    km,
    minutes: sum((d) => d.minutes),
    drives: sum((d) => d.drives),
    used,
    measuredKm,
    efficiency: used !== null && used > 0 ? (1000 * used) / measuredKm : null,
    longest: Math.max(0, ...days.map((d) => d.longest ?? 0)),
    charges: sum((d) => d.charges),
    added: sum((d) => d.added),
    priced,
    cost: priced ? sum((d) => d.cost ?? 0) : null,
    estimated: sum((d) => d.estimated),
  };
}

export function metric(
  label: string,
  value: string,
  detail: string | null = null,
) {
  return { label, value, detail };
}

export function reportCard(
  dates: BriefingDates,
  rows: BriefingDay[],
  previous: BriefingDay[],
  yearAgo: BriefingDay[],
  f: Formatter,
): BriefingCard {
  const { t } = f;
  const title =
    dates.period === "week"
      ? t("Weekly report")
      : dates.period === "month"
        ? t("Monthly report")
        : dates.ongoing
          ? t("Today’s brief")
          : t("Daily report");
  const notes: string[] = [];
  if (dates.ongoing)
    notes.push(t("Through {0} · {1}", f.clock(dates.current.end), f.timeZone));
  if (!rows.length)
    return {
      title,
      metrics: [],
      notes: [...notes, t("No completed drives or charges in this period.")],
      warning: false,
    };
  const current = reportTotals(rows);
  const prior = reportTotals(previous);
  function change(value: number | null, base: number | null) {
    if (base === null || base <= 0 || value === null) return null;
    const delta = Math.round(1000 * (value / base - 1)) / 10;
    return `${delta > 0 ? "+" : ""}${f.number(delta, 1)}%`;
  }
  const metrics = [
    metric(
      t("Distance"),
      f.distance(current.km),
      current.drives === 1
        ? t("1 drive")
        : t("{0} drives", f.number(current.drives)),
    ),
    metric(t("Driving time"), f.duration(current.minutes)),
    metric(
      t("Energy used"),
      f.energyFine(current.used),
      current.km - current.measuredKm > 0.01
        ? t("Measured over {0}", f.distance(current.measuredKm))
        : null,
    ),
    metric(t("Efficiency"), f.efficiency(current.efficiency)),
    metric(
      t("Charged"),
      f.energyFine(current.added),
      current.charges === 1
        ? t("1 charging session")
        : t("{0} charging sessions", f.number(current.charges)),
    ),
    metric(
      current.priced < current.charges
        ? t("Partial cost")
        : current.estimated
          ? t("Estimated cost")
          : t("Charging cost"),
      f.cost(current.cost),
      current.charges
        ? t(
            "{0} of {1} priced · {2} estimated",
            current.priced,
            current.charges,
            current.estimated,
          )
        : null,
    ),
  ];
  const distanceChange = current.drives ? change(current.km, prior.km) : null;
  const compare = [
    [t("Distance"), distanceChange],
    [
      t("Driving time"),
      current.drives ? change(current.minutes, prior.minutes) : null,
    ],
    [
      t("Efficiency"),
      change(
        f.efficiencyValue(current.efficiency),
        f.efficiencyValue(prior.efficiency),
      ),
    ],
    [
      t("Charging cost"),
      current.charges === current.priced && prior.charges === prior.priced
        ? change(current.cost, prior.cost)
        : null,
    ],
  ].flatMap(([label, value]) => (value ? [`${label} ${value}`] : []));
  if (compare.length) {
    const when =
      dates.period === "day"
        ? t("Previous day")
        : dates.period === "week"
          ? t("Previous week")
          : t("Previous month");
    notes.push(
      dates.ongoing &&
        dates.prior.end.getTime() !== dates.current.start.getTime()
        ? t("{0} to the same point · {1}", when, compare.join(" · "))
        : t(
            "Compared with the {0} · {1}",
            when.toLowerCase(),
            compare.join(" · "),
          ),
    );
  } else notes.push(t("Not enough comparable records in the previous period."));
  const annual = current.drives
    ? change(current.km, reportTotals(yearAgo).km)
    : null;
  if (annual)
    notes.push(t("Distance vs. the same month last year · {0}", annual));
  const peak = rows
    .filter((d) => d.used !== null)
    .sort((a, b) => (b.used ?? 0) - (a.used ?? 0))[0];
  if (dates.period !== "day" && peak && peak.used)
    notes.push(
      t(
        "Most driving energy on {0} · {1} over {2}",
        peak.day,
        f.energyFine(peak.used),
        f.distance(peak.measuredKm),
      ),
    );
  const best = rows
    .filter((d) => d.bestWhPerKm !== null)
    .sort((a, b) => a.bestWhPerKm! - b.bestWhPerKm!)[0];
  if (dates.period !== "day" && best)
    notes.push(
      t(
        "Most efficient drive of at least {0} · {1} · {2}",
        f.distance(5),
        best.day,
        f.efficiency(best.bestWhPerKm),
      ),
    );
  if (current.longest > 0)
    notes.push(t("Longest drive · {0}", f.distance(current.longest)));
  if (current.km - current.measuredKm > 0.01)
    notes.push(
      t(
        "Energy readings cover {0} of {1}.",
        f.distance(current.measuredKm),
        f.distance(current.km),
      ),
    );
  notes.push(
    t("Completed drives and charges count on their local start date."),
  );
  return { title, metrics, notes, warning: false };
}

export function reportPage(
  dates: BriefingDates,
  report: BriefingCard,
  forecast: BriefingCard | null,
  parking: BriefingCard | null,
  f: Formatter,
  rows: BriefingDay[] = [],
): BriefingPage {
  const { t } = f;
  const dateText =
    dates.first === dates.last ? dates.first : `${dates.first} – ${dates.last}`;
  const max = Math.max(0, ...rows.map((row) => row.km));
  const days =
    dates.period === "day"
      ? []
      : rows.map((row) => {
          const distance = f.distance(row.km);
          const label = t(
            "{0} · {1} charged",
            row.day,
            f.energyFine(row.added),
          );
          return {
            day: row.day,
            label,
            distance,
            share: max > 0 ? Math.max(0, row.km / max) : 0,
            spokenLabel: t("Daily report for {0} · {1}", label, distance),
          };
        });
  return {
    title: t("Driving reports"),
    period: dates.period,
    dates: dateText,
    shareDates: dates.ongoing
      ? t("{0} · through {1}", dateText, f.clock(dates.current.end))
      : dateText,
    days,
    previous: dates.previous,
    next: dates.next,
    controls: {
      day: t("Day"),
      week: t("Week"),
      month: t("Month"),
      back: t("Previous period"),
      forward: t("Next period"),
      latest: t("Current period"),
      breakdown: t("Distance by active day"),
      reserve: t("Battery reserve"),
      share: t("Share report"),
    },
    report,
    forecast,
    parking,
  };
}

export function todayLine(
  records: DayRecords,
  start: Date,
  now: Date,
  f: Formatter,
) {
  const { t } = f;
  const finished = (event: { start: Date; end: Date | null }) =>
    event.start >= start &&
    event.start < now &&
    event.end !== null &&
    event.end >= event.start &&
    event.end <= now;
  const drives = records.drives.filter(finished);
  const charges = records.charges.filter(
    (c) => finished(c) && (c.energyAddedKwh ?? 0) > 0.01,
  );
  if (!drives.length && !charges.length)
    return t("No completed drives or charges today.");
  return t(
    "Today · {0} · {1} · {2} charged",
    f.distance(drives.reduce((total, d) => total + (d.distanceKm ?? 0), 0)),
    drives.length === 1 ? t("1 drive") : t("{0} drives", drives.length),
    f.energyFine(
      charges.reduce((total, c) => total + (c.energyAddedKwh ?? 0), 0),
    ),
  );
}
