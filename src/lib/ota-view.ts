import type {
  AppPanel,
  AppRecord,
  AppTarget,
  OtaReportPage,
} from "./app/contract";
import { spokenLabel } from "./app/spoken";
import { evidenceDate } from "./battery-evidence-view";
import type { Formatter } from "./format";
import type {
  OtaCharge,
  OtaDrive,
  OtaInput,
  OtaMetric,
  OtaParking,
  OtaWindow,
  otaComparison,
} from "./ota-comparison";

type Comparison = ReturnType<typeof otaComparison>;
type Report = {
  update: OtaInput["update"];
  days: OtaWindow;
  comparison: Comparison;
};

function record(
  f: Formatter,
  key: string,
  title: string,
  detail: string,
  before: AppTarget | null,
  after: AppTarget | null,
  note: string | null = null,
): AppRecord {
  return {
    key,
    rank: null,
    title,
    badge: null,
    value: null,
    detail,
    note,
    bar: null,
    target: before,
    links: after ? [{ label: f.t("View after update"), target: after }] : [],
    spokenLabel: spokenLabel([title, detail, note], f.language),
  };
}

function panel<T, D>(
  f: Formatter,
  title: string,
  metric: OtaMetric<T, D>,
  unit: string,
  records: AppRecord[],
  percentChange = false,
  factor = 1,
  changeUnit = unit,
): AppPanel {
  const { t } = f;
  const ready = metric.beforeValue !== null && metric.afterValue !== null;
  const before =
    metric.beforeValue === null ? null : metric.beforeValue * factor;
  const after = metric.afterValue === null ? null : metric.afterValue * factor;
  const delta = before !== null && after !== null ? after - before : null;
  const change =
    delta === null
      ? null
      : percentChange
        ? before === 0
          ? null
          : `${f.number((delta / before!) * 100, 1)}%`
        : `${f.number(delta, 1)} ${changeUnit}`;
  const summary = ready
    ? t(
        "Before {0} · after {1} · change {2}",
        `${f.number(before!, 1)} ${unit}`,
        `${f.number(after!, 1)} ${unit}`,
        change ?? "—",
      )
    : t(
        "{0} pairs available; {1} more needed.",
        metric.pairs.length,
        Math.max(0, metric.minimum - metric.pairs.length),
      );
  return {
    title,
    note: null,
    blocks: [
      { kind: "note", text: summary },
      {
        kind: "note",
        role: "caption",
        text: t(
          "Records before: {0}; after: {1}; matched pairs: {2}.",
          metric.beforeCount,
          metric.afterCount,
          metric.pairs.length,
        ),
      },
      {
        kind: "note",
        role: "caption",
        text: t(
          "Incomplete or crossing the window before: {0}; after: {1}.",
          metric.beforeBoundary,
          metric.afterBoundary,
        ),
      },
      {
        kind: "note",
        role: "caption",
        text: t(
          "Missing required data before: {0}; after: {1}. Other records had no compatible match.",
          metric.beforeMissing,
          metric.afterMissing,
        ),
      },
      ...(records.length ? [{ kind: "records" as const, rows: records }] : []),
    ],
  };
}

export function otaView(
  report: Report,
  f: Formatter,
  now: Date,
): OtaReportPage {
  const { t } = f;
  const { comparison: c } = report;
  const factor = 100 / (f.distanceValue(100) ?? 100);
  const driving = c.drive.pairs.map(({ before: a, after: b }) =>
    record(
      f,
      `drive-${a.id}-${b.id}`,
      `${evidenceDate(a.startAt, f)} → ${evidenceDate(b.startAt, f)}`,
      t(
        "{0} → {1} kWh/100 {2} · outside {3} → {4}",
        f.number((a.energyKwh! / a.distanceKm!) * 100 * factor, 1),
        f.number((b.energyKwh! / b.distanceKm!) * 100 * factor, 1),
        f.units.distance,
        f.temperature(a.outsideC),
        f.temperature(b.outsideC),
      ),
      { kind: "drive", id: a.id },
      { kind: "drive", id: b.id },
    ),
  );
  const parking = (pairs: Comparison["drain"]["pairs"], sleep: boolean) =>
    pairs.map(({ before: a, after: b }) =>
      record(
        f,
        `parking-${a.start.getTime()}-${b.start.getTime()}`,
        `${evidenceDate(a.start, f)} → ${evidenceDate(b.start, f)}`,
        sleep
          ? t(
              "Asleep {0}% → {1}% · offline {2} → {3} · unknown {4} → {5}",
              f.number((a.asleepS / a.durationS) * 100, 1),
              f.number((b.asleepS / b.durationS) * 100, 1),
              f.duration(a.offlineS / 60),
              f.duration(b.offlineS / 60),
              f.duration(
                Math.max(0, a.durationS - a.asleepS - a.offlineS - a.onlineS) /
                  60,
              ),
              f.duration(
                Math.max(0, b.durationS - b.asleepS - b.offlineS - b.onlineS) /
                  60,
              ),
            )
          : t(
              "Level change per day: {0} → {1} percentage points",
              f.number(((a.startLevel - a.endLevel) * 86400) / a.durationS, 1),
              f.number(((b.startLevel - b.endLevel) * 86400) / b.durationS, 1),
            ),
        null,
        null,
      ),
    );
  const charging = c.charging.pairs.map(({ before: a, after: b, data }) =>
    record(
      f,
      `charge-${a.id}-${b.id}`,
      `${evidenceDate(a.startAt, f)} → ${evidenceDate(b.startAt, f)}`,
      t(
        "{0}%–{1}% · {2} → {3} kW",
        data.low,
        data.high,
        f.number(data.before.energy / data.before.hours, 1),
        f.number(data.after.energy / data.after.hours, 1),
      ),
      { kind: "charge", id: a.id },
      { kind: "charge", id: b.id },
    ),
  );
  const panels = [
    panel<OtaDrive, null>(
      f,
      t("Driving energy"),
      c.drive,
      `kWh/100 ${f.units.distance}`,
      driving,
      true,
      factor,
    ),
    panel<OtaParking, null>(
      f,
      t("Parked level loss"),
      c.drain,
      t("percentage points/day"),
      parking(c.drain.pairs, false),
    ),
    panel<OtaCharge, Comparison["charging"]["pairs"][number]["data"]>(
      f,
      t("DC fast charging power"),
      c.charging,
      "kW",
      charging,
    ),
    panel<OtaParking, null>(
      f,
      t("Time asleep"),
      c.asleep,
      "%",
      parking(c.asleep.pairs, true),
      false,
      1,
      t("percentage points"),
    ),
  ];
  const subtitle = report.update.endAt
    ? t(
        "Installed {0} · {1} days of data after update",
        evidenceDate(report.update.endAt, f),
        c.bounds.daysAfter,
      )
    : t("Update in progress");
  return {
    title: t("Software update {0}", report.update.version),
    subtitle,
    days: report.days,
    updated: t("Updated {0}", evidenceDate(now, f)),
    panels,
    note: t(
      "Records crossing an installation boundary are excluded. Weather, load and driving style also affect results; the data cannot isolate the effect of firmware.",
    ),
  };
}
