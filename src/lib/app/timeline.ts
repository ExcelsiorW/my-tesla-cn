import type { Formatter } from "../format";
import { shiftDayKey } from "../insights";
import type { DayRecords } from "../timeline-data";
import { isQuietDay, lastActiveDay, timelineView } from "../timeline-view";
import type { TimelinePage } from "./contract";
import { dayStrip } from "./overview";
import { spokenLabel } from "./spoken";
import { appStat } from "./values";

function plural(
  count: number,
  one: string,
  many: string,
  f: Formatter,
): string {
  return `${count} ${f.t(count === 1 ? one : many)}`;
}

export function timelinePage(
  records: DayRecords,
  day: string,
  today: string,
  window: { start: Date; end: Date },
  f: Formatter,
  now: Date,
  lastActivity: Date | null,
): TimelinePage {
  const view = timelineView(records, window, now, f);
  const quiet = isQuietDay(records);
  const rest = appStat(view.rest.label, `${view.rest.percent}%`, {
    detail: view.rest.detail,
  });
  return {
    day,
    title: f.day(window.start, now),
    previous: shiftDayKey(day, -1),
    next: day < today ? shiftDayKey(day, 1) : null,
    stats: quiet
      ? view.segments.length
        ? [rest]
        : []
      : [
          appStat(
            f.t("Driven"),
            `${f.number(Math.round(f.distanceValue(view.drivenKm) ?? 0))} ${f.units.distance}`,
            { detail: plural(records.drives.length, "drive", "drives", f) },
          ),
          appStat(f.t("Driving time"), f.duration(view.drivingMin)),
          appStat(f.t("Charged"), `${f.number(view.chargedKwh, 1)} kWh`, {
            detail: plural(records.charges.length, "session", "sessions", f),
          }),
          rest,
        ],
    strip: dayStrip({ ...records, ...window }, f, now),
    lastActive: quiet ? lastActiveDay(lastActivity, f, now) : null,
    rows: view.rows.map((row) => ({
      key: `${row.item.kind}-${row.item.start.getTime()}`,
      kind: row.item.kind,
      time: row.time,
      title: row.title,
      detail: row.detail,
      target: row.target,
      label: spokenLabel([row.time, row.title, row.detail], f.language),
    })),
  };
}
