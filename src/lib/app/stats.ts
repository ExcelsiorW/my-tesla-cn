import { assessConsumption, ratedWhPerKm } from "../assessment";
import type { Formatter } from "../format";
import { bucketUnit, weekGrid, type PeriodId } from "../insights";
import type { Preferences } from "../preferences";
import type { Car } from "../queries";
import { speedBands, speedEdges, type SpeedBandRow } from "../speed-bands";
import type {
  ChargeTotals,
  DriveTotals,
  EfficiencyPoint,
  LongDrive,
  PressurePoint,
  SoftwareUpdate,
  StatsBucket,
} from "../stats-data";
import {
  bucketRows,
  efficiencyBands,
  efficiencyScatter,
  pressureRows,
  softwareUpdateLimit,
  statsTotals,
  updateDays,
} from "../stats-figures";
import { leakWarning, type SlowLeak } from "../tire-leak";
import { odometerRows, type OdometerPoint } from "../trends";
import { efficiencyDigits } from "../units";
import { buildChart } from "./chart";
import type { AppBlock, InsightPage } from "./contract";
import { chartBlock, panel, periodChoices, periodLabel } from "./panels";
import { appStat, statsWithValue } from "./values";

export type StatsInput = {
  buckets: StatsBucket[];
  drives: DriveTotals;
  charges: ChargeTotals;
  efficiency: EfficiencyPoint[];
  starts: { weekday: number; hour: number; drives: number }[];
  pressure: PressurePoint[];
  updates: SoftwareUpdate[];
  longest: LongDrive[];
  speedRows: SpeedBandRow[];
  leaks: SlowLeak[];
  odometer: OdometerPoint[];
};

type StatsSettings = Pick<
  Preferences,
  | "weekStart"
  | "temperature"
  | "pressure"
  | "currency"
  | "distance"
  | "efficiency"
>;

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const pressureTooltipDigits = { bar: 2, psi: 1, kpa: 0 };

function plural(
  count: number,
  one: string,
  many: string,
  f: Formatter,
): string {
  return `${count} ${f.t(count === 1 ? one : many)}`;
}

export function heatmap(
  starts: StatsInput["starts"],
  sundayFirst: boolean,
  f: Formatter,
  unit = "drives",
): AppBlock {
  const grid = weekGrid(starts);
  const order = sundayFirst ? [6, 0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
  return {
    kind: "heatmap",
    rows: order.map((day) => ({
      label: f.t(weekdays[day]!),
      values: grid[day] ?? [],
    })),
    hours: [0, 6, 12, 18, 24].map((hour) => f.hour(hour)),
    max: Math.max(1, ...grid.flat()),
    unit: f.t(unit),
  };
}

export function statsHero(
  drives: DriveTotals,
  charges: ChargeTotals,
  car: Car,
  f: Formatter,
): Pick<InsightPage, "hero" | "heroBlocks"> {
  const { whPerKm, distanceTotal, costPer100 } = statsTotals(
    drives,
    charges.cost,
    f,
  );
  return {
    hero: statsWithValue([
      appStat(
        f.t("Distance"),
        `${f.number(distanceTotal)} ${f.units.distance}`,
        {
          detail: plural(drives.drives, "drive", "drives", f),
        },
      ),
      appStat(f.t("Driving time"), f.duration(drives.minutes)),
      appStat(f.t("Energy used"), `${f.number(drives.usedKwh)} kWh`),
      appStat(f.t("Efficiency"), f.efficiency(whPerKm), {
        assessment: assessConsumption(
          whPerKm,
          ratedWhPerKm(car),
          f,
          drives.distanceKm,
        ),
      }),
    ]),
    heroBlocks: [
      {
        kind: "stats",
        stats: statsWithValue([
          appStat(f.t("Charged"), `${f.number(charges.addedKwh)} kWh`, {
            detail: plural(charges.sessions, "session", "sessions", f),
          }),
          appStat(f.t("Charging cost"), f.cost(charges.cost), {
            detail:
              costPer100 === null
                ? null
                : f.t("{0} per 100 {1}", f.cost(costPer100), f.units.distance),
          }),
          appStat(
            f.t("Top speed"),
            drives.speedMaxKmh === null
              ? "—"
              : `${f.number(f.speedValue(drives.speedMaxKmh) ?? 0)} ${f.units.speed}`,
          ),
          appStat(
            f.t("Longest drive"),
            drives.longestKm === null
              ? "—"
              : `${f.number(f.distanceValue(drives.longestKm) ?? 0)} ${f.units.distance}`,
          ),
        ]),
      },
    ],
  };
}

export function statsPage(
  input: StatsInput,
  car: Car,
  settings: StatsSettings,
  period: PeriodId,
  f: Formatter,
  now: Date,
): InsightPage {
  const { drives, charges } = input;
  const unit = bucketUnit(period);
  const bucketNote = f.t("Per {0}", f.t(unit));
  const odometerSeries = odometerRows(input.odometer, f);
  const xFormat = unit === "month" ? "month" : "day";
  const rows = bucketRows(input.buckets, f);
  const style = f.chartStyle;
  const bucketChart = (
    title: string,
    series: Parameters<typeof buildChart>[0]["series"],
    left: "zero" | "auto" = "zero",
  ) => buildChart({ title, rows, xKey: "at", xFormat, style, series, left });
  const temperatureBandRows = efficiencyBands(
    input.efficiency,
    f,
    settings.temperature === "f",
  );
  const speeds = speedBands(
    input.speedRows,
    speedEdges(settings.distance).shown,
  );
  const scatter = efficiencyScatter(input.efficiency, f).sort(
    (a, b) => a.x - b.x,
  );
  const pressureDigits = pressureTooltipDigits[settings.pressure];
  const tires = [
    ["frontLeft", "Front left", "chart1", "solid"],
    ["frontRight", "Front right", "chart3", "dashed"],
    ["rearLeft", "Rear left", "chart4", "dotted"],
    ["rearRight", "Rear right", "charge", "dashDot"],
  ] as const;

  return {
    title: f.t("Stats"),
    subtitle: periodLabel(period, f),
    period,
    periods: periodChoices(f),
    ...statsHero(drives, charges, car, f),
    sections: [
      {
        title: null,
        subtitle: null,
        period: false,
        panels: [
          panel(
            f.t("Distance ({0})", f.units.distance),
            [
              drives.drives > 0 &&
                chartBlock(
                  bucketChart(f.t("Distance"), [
                    {
                      key: "distance",
                      label: f.t("Distance"),
                      unit: f.units.distance,
                      color: "chart1",
                      kind: "bar",
                      digits: 1,
                    },
                  ]),
                ),
            ],
            bucketNote,
            f.t,
          ),
          panel(
            f.t("Odometer ({0})", f.units.distance),
            [
              odometerSeries.length > 1 &&
                chartBlock(
                  buildChart({
                    title: f.t("Odometer"),
                    rows: odometerSeries,
                    xKey: "at",
                    xFormat: "day",
                    style,
                    series: [
                      {
                        key: "odometer",
                        label: f.t("Odometer"),
                        unit: f.units.distance,
                        color: "chart1",
                      },
                    ],
                  }),
                ),
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Energy (kWh)"),
            [
              (drives.drives > 0 || charges.sessions > 0) &&
                chartBlock(
                  bucketChart(f.t("Energy"), [
                    {
                      key: "used",
                      label: f.t("Used"),
                      unit: "kWh",
                      color: "chart1",
                      kind: "bar",
                      digits: 1,
                    },
                    {
                      key: "charged",
                      label: f.t("Charged"),
                      unit: "kWh",
                      color: "charge",
                      kind: "bar",
                      digits: 1,
                    },
                  ]),
                ),
            ],
            bucketNote,
            f.t,
          ),
          ...(charges.cost === null
            ? []
            : [
                panel(
                  settings.currency === "none"
                    ? f.t("Charging cost")
                    : f.t("Charging cost ({0})", settings.currency),
                  [
                    chartBlock(
                      bucketChart(f.t("Charging cost"), [
                        {
                          key: "cost",
                          label: f.t("Cost"),
                          unit: "",
                          color: "charge",
                          kind: "bar",
                          digits: 2,
                        },
                      ]),
                    ),
                  ],
                  [
                    bucketNote,
                    charges.estimatedCosts
                      ? f.t(
                          "{0} of {1} charges from your price",
                          charges.estimatedCosts,
                          charges.sessions,
                        )
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  f.t,
                ),
              ]),
          panel(
            f.t("Temperature ({0})", f.units.temperature),
            [
              chartBlock(
                bucketChart(
                  f.t("Temperature"),
                  [
                    {
                      key: "outside",
                      label: f.t("Outside"),
                      unit: f.units.temperature,
                      color: "chart1",
                      digits: 1,
                    },
                    {
                      key: "cabin",
                      label: f.t("Cabin"),
                      unit: f.units.temperature,
                      color: "chart4",
                      digits: 1,
                    },
                  ],
                  "auto",
                ),
              ),
            ],
            f.t("Average while driving, per {0}", f.t(unit)),
            f.t,
          ),
          panel(
            f.t("Efficiency ({0}) and temperature", f.units.efficiency),
            [
              scatter.length > 2 &&
                chartBlock(
                  buildChart({
                    title: f.t("Efficiency and temperature"),
                    rows: scatter,
                    xKey: "x",
                    xFormat: "number",
                    xUnit: f.units.temperature,
                    style,
                    series: [
                      {
                        key: "y",
                        label: f.t("Efficiency"),
                        unit: f.units.efficiency,
                        color: "chart1",
                        kind: "dot",
                        digits: efficiencyDigits(settings),
                      },
                    ],
                  }),
                ),
            ],
            null,
            f.t,
          ),
          panel(
            f.t("By temperature"),
            [
              temperatureBandRows.length > 0 && {
                kind: "shares",
                rows: temperatureBandRows.map((band) => ({
                  label: f.t(
                    "{0} to {1} {2}",
                    band.from,
                    band.to,
                    f.units.temperature,
                  ),
                  share: band.share,
                  text: `${f.distance(band.distanceKm)} · ${f.efficiency(band.whPerKm)}`,
                  color: "primary",
                })),
              },
            ],
            temperatureBandRows.length ? f.t("Share of distance") : null,
            f.t,
          ),
          panel(
            f.t("By speed"),
            [
              speeds.length > 0 && {
                kind: "shares",
                rows: speeds.map((band) => ({
                  label:
                    band.to === null
                      ? `${band.from}+ ${f.units.speed}`
                      : f.t(
                          "{0} to {1} {2}",
                          band.from,
                          band.to,
                          f.units.speed,
                        ),
                  share: band.share,
                  text: `${Math.round(band.share * 100)}% · ${f.efficiency(band.whPerKm)}`,
                  color: "primary",
                })),
              },
            ],
            speeds.length ? f.t("Share of driving time") : null,
            f.t,
          ),
          panel(
            f.t("When the car drives"),
            [
              drives.drives > 0 &&
                heatmap(input.starts, settings.weekStart === "sunday", f),
            ],
            drives.drives ? f.t("Drive starts") : null,
            f.t,
          ),
          panel(
            f.t("Longest drives"),
            [
              input.longest.length > 0 && {
                kind: "records",
                rows: input.longest.map((drive, index) => ({
                  key: String(drive.id),
                  rank: index + 1,
                  title: `${drive.from} → ${drive.to}`,
                  badge: null,
                  value: f.distance(drive.distanceKm),
                  detail: `${f.day(drive.startAt, now)} · ${f.duration(drive.durationMin)}`,
                  note: null,
                  bar: null,
                  target: { kind: "drive", id: drive.id },
                  links: [],
                })),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Tire pressure ({0})", f.units.pressure),
            [
              chartBlock(
                buildChart({
                  title: f.t("Tire pressure"),
                  rows: pressureRows(input.pressure, f),
                  xKey: "at",
                  xFormat: "day",
                  style,
                  series: tires.map(([key, label, color, dash]) => ({
                    key,
                    label: f.t(label),
                    unit: f.units.pressure,
                    color,
                    dash,
                    digits: pressureDigits,
                  })),
                }),
              ),
              ...input.leaks.map((leak): AppBlock => ({
                kind: "notice",
                text: leakWarning(leak, (bar) => f.pressure(bar), f.t),
              })),
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Software, last {0} updates", softwareUpdateLimit),
            [
              input.updates.length > 0 && {
                kind: "records",
                rows: updateDays(input.updates, now).map(
                  ({ update, days }, index) => ({
                    key: String(update.startAt.getTime()),
                    rank: null,
                    title: update.version,
                    badge: null,
                    value: `${index === 0 ? `${f.t("Current")} · ` : ""}${plural(days, "day", "days", f)}`,
                    detail: `${f.day(update.startAt, now)}${
                      update.endAt
                        ? f.t(
                            " · Installed in {0}",
                            f.duration(
                              (update.endAt.getTime() -
                                update.startAt.getTime()) /
                                60_000,
                            ),
                          )
                        : ""
                    }`,
                    note: null,
                    bar: null,
                    target: update.id ? { kind: "ota", id: update.id } : null,
                    links: [],
                  }),
                ),
              },
            ],
            null,
            f.t,
          ),
        ],
      },
    ],
  };
}
