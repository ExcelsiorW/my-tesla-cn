import {
  assessAsleep,
  assessChargingEfficiency,
  assessIdleLoss,
  assessIdlePower,
} from "../assessment";
import type { BatteryCapacityPoint } from "../battery-capacity-sql";
import { batteryEvidence } from "../battery-evidence";
import {
  batteryChartChoices,
  batteryChartRows,
  batteryEvidenceView,
} from "../battery-evidence-view";
import type { BatteryChargingContext } from "../battery-context-sql";
import type { batteryHistoricalEstimates } from "../battery-history";
import type { BatteryNow, BatteryTotals } from "../battery-data";
import {
  batteryFigures,
  batteryHealthDetails,
  chargeAdvice,
  idleWatts,
  levelChargeHistogram,
} from "../battery-figures";
import type { Formatter } from "../format";
import {
  drainRate,
  levelShares,
  type IdlePeriod,
  type PeriodId,
} from "../insights";
import {
  levelTrendRows,
  rangeByLevel,
  rangeByTemperature,
  stateShares,
  type LevelTrendPoint,
  type RangeGroup,
  type StateTime,
} from "../trends";
import { buildChart } from "./chart";
import type { InsightPage, ShareColor } from "./contract";
import { chartBlock, panel, periodChoices, periodLabel } from "./panels";
import { spokenLabel } from "./spoken";
import { appStat, appValue, noRecordCell, statsWithValue } from "./values";

export type BatteryInput = {
  capacity: BatteryCapacityPoint[];
  historical?: ReturnType<typeof batteryHistoricalEstimates>;
  chargingContext?: BatteryChargingContext | null;
  latest: BatteryNow;
  totals: BatteryTotals;
  levels: { level: number; seconds: number }[];
  charges: { startLevel: number; endLevel: number; endAt: Date }[];
  idle: IdlePeriod[];
  minimumKwh: number | null;
  usableKwhNew: number | null;
  levelTrend: LevelTrendPoint[];
  ranges: { byTemperature: RangeGroup[]; byLevel: RangeGroup[] };
  states: StateTime[];
  lfpBattery: boolean;
};

const idleRows = 8;

function percentText(share: number): string {
  return `${Math.round(share * 100)}%`;
}

function kwhShare(
  label: string,
  kwh: number,
  total: number,
  color: ShareColor,
  f: Formatter,
) {
  const share = total ? kwh / total : 0;
  return {
    label: f.t(label),
    share,
    text: f.t("{0} kWh · {1}", f.number(kwh), percentText(share)),
    color,
  };
}

export function batteryPage(
  input: BatteryInput,
  period: PeriodId,
  f: Formatter,
  now: Date,
): InsightPage {
  const { capacity, totals, levels, charges, idle } = input;
  const figures = batteryFigures(
    capacity,
    input.latest,
    totals,
    input.usableKwhNew,
  );
  const { estimate, health, efficiency, totalCharged } = figures;
  const details = batteryHealthDetails(
    estimate,
    input.minimumKwh,
    capacity.at(-1)?.odometerKm ?? null,
    f,
  );
  const evidence = batteryEvidence(
    capacity,
    input.usableKwhNew,
    now,
    input.historical,
  );
  const evidenceView = batteryEvidenceView(evidence, f, input.chargingContext);
  const chartChoices = batteryChartChoices(f);
  const series = capacity.map((point) => ({
    at: point.at.getTime(),
    range: Math.round(f.distanceValue(point.rangeKm) ?? 0),
  }));
  const shares = levelShares(
    levels.map((row) => ({ level: row.level, weightMs: row.seconds * 1000 })),
  );
  const advice = chargeAdvice(input.lfpBattery, charges, now, f.t);
  const levelSeries = levelTrendRows(input.levelTrend);
  const stateTime = stateShares(input.states);
  const rangeByOutside = rangeByTemperature(input.ranges.byTemperature, f);
  const rangeByBattery = rangeByLevel(input.ranges.byLevel, f);
  const trackedHours = levels.reduce((sum, row) => sum + row.seconds, 0) / 3600;
  const drain = drainRate(idle);
  const style = f.chartStyle;
  return {
    title: f.t("Battery"),
    subtitle: null,
    period,
    periods: periodChoices(f),
    hero: statsWithValue([
      appStat(
        f.t("Health"),
        health === null ? "—" : `${f.number(health, 1)}%`,
        {
          assessment: details.assessment,
          detail: details.detail,
        },
      ),
      appStat(
        f.t("Capacity now"),
        estimate ? `${f.number(estimate.nowKwh, 1)} kWh` : "—",
        {
          detail: details.referenceDetail,
        },
      ),
      appStat(
        f.t("Range at 100%"),
        figures.rangeNow === null
          ? "—"
          : `${f.number(Math.round(f.distanceValue(figures.rangeNow) ?? 0))} ${f.units.distance}`,
        {
          detail: figures.bestRange
            ? f.t("Best {0}", f.distance(figures.bestRange))
            : null,
        },
      ),
      appStat(
        f.t("Charge cycles"),
        figures.cycles === null ? "—" : f.number(figures.cycles, 1),
        {
          detail:
            figures.cycles === null
              ? null
              : f.t("{0} kWh added", f.number(totals.addedKwh)),
        },
      ),
    ]),
    heroBlocks:
      estimate && health !== null && details.caption
        ? [
            {
              kind: "progress",
              share: health / 100,
              start: "0 kWh",
              end: f.t(
                "{0} of {1} kWh",
                f.number(estimate.nowKwh, 1),
                f.number(estimate.referenceKwh, 1),
              ),
            },
            { kind: "note", role: "caption", text: details.caption },
          ]
        : [],
    sections: [
      {
        title: null,
        subtitle: null,
        period: false,
        panels: [
          panel(
            f.t("Why is this the estimate?"),
            [
              ...evidenceView.notes.map((text) => ({
                kind: "note" as const,
                text,
              })),
              evidenceView.sampleNote !== null && {
                kind: "note",
                role: "body",
                text: evidenceView.sampleNote,
              },
              evidenceView.samples.length > 0 && {
                kind: "records",
                rows: evidenceView.samples.map((row, index) => ({
                  key: String(row.id ?? index),
                  rank: null,
                  title: row.title,
                  badge: null,
                  value: row.value,
                  detail: row.detail,
                  note: row.note || null,
                  bar: null,
                  target: row.id ? { kind: "charge", id: row.id } : null,
                  links: [],
                  spokenLabel: spokenLabel(
                    [row.title, row.value, row.detail, row.note],
                    f.language,
                  ),
                })),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Capacity (kWh)"),
            [
              evidence.history.length > 1 && {
                kind: "chart-options",
                axisLabel: f.t("Horizontal axis"),
                temperatureLabel: f.t("Outside temperature"),
                ...chartChoices,
                empty: f.t(
                  "Not enough matching records or odometer readings for this chart.",
                ),
                charts: chartChoices.axes.flatMap((axis) =>
                  chartChoices.temperatures.map((temperature) => ({
                    axis: axis.id,
                    temperature: temperature.id,
                    chart: buildChart({
                      title: f.t("Capacity"),
                      rows: batteryChartRows(
                        evidence,
                        f,
                        axis.id,
                        temperature.id,
                      ),
                      xKey: "x",
                      xFormat: axis.id === "date" ? "day" : "number",
                      xUnit:
                        axis.id === "distance" ? f.units.distance : undefined,
                      style,
                      series: [
                        {
                          key: "kwh",
                          label: f.t("Capacity"),
                          unit: "kWh",
                          color: "chart1",
                          kind: "area",
                          digits: 1,
                        },
                      ],
                    }),
                  })),
                ),
              },
              evidence.history.length > 1 && {
                kind: "note",
                role: "caption",
                text: f.t(
                  "Temperature filters estimated points; each estimate still uses all qualifying charges available at that time.",
                ),
              },
            ],
            f.t("Estimated after each long charge"),
            f.t,
          ),
          panel(
            f.t("Range at 100% ({0})", f.units.distance),
            [
              chartBlock(
                buildChart({
                  title: f.t("Range"),
                  rows: series,
                  xKey: "at",
                  xFormat: "day",
                  style,
                  series: [
                    {
                      key: "range",
                      label: f.t("Range"),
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
            f.t("Charging energy"),
            totals.sessions
              ? [
                  {
                    kind: "stats",
                    stats: [
                      appStat(
                        f.t("Added"),
                        `${f.number(totals.addedKwh)} kWh`,
                        {
                          detail: `${totals.sessions} ${f.t(totals.sessions === 1 ? "session" : "sessions")}`,
                        },
                      ),
                      appStat(
                        f.t("Efficiency"),
                        efficiency === null
                          ? "—"
                          : `${Math.round(efficiency * 100)}%`,
                        {
                          assessment: assessChargingEfficiency(
                            efficiency === null ? null : efficiency * 100,
                            totals.dcKwh > totals.acKwh,
                            f.t,
                          ),
                          detail: f.t(
                            "Input {0} kWh",
                            f.number(totals.usedKwh),
                          ),
                        },
                      ),
                    ],
                  },
                  {
                    kind: "shares",
                    rows: [
                      kwhShare("AC", totals.acKwh, totalCharged, "charge", f),
                      kwhShare(
                        "DC fast",
                        totals.dcKwh,
                        totalCharged,
                        "primary",
                        f,
                      ),
                    ],
                  },
                ]
              : [],
            null,
            f.t,
          ),
        ],
      },
      {
        title: f.t("Habits"),
        subtitle: periodLabel(period, f),
        period: true,
        panels: [
          panel(
            f.t("Time at each level"),
            trackedHours
              ? [
                  {
                    kind: "shares",
                    rows: [...shares].reverse().map((band) => ({
                      label: f.t(band.label),
                      share: band.share,
                      text: percentText(band.share),
                      color: "primary" as const,
                    })),
                  },
                ]
              : [],
            trackedHours ? f.t("{0} h recorded", f.number(trackedHours)) : null,
            f.t,
          ),
          panel(
            f.t("Charge start and end levels"),
            charges.length
              ? [
                  chartBlock(
                    buildChart({
                      title: f.t("Charge levels"),
                      rows: levelChargeHistogram(charges),
                      xKey: "level",
                      xFormat: "percent",
                      style,
                      left: "count",
                      series: [
                        {
                          key: "start",
                          label: f.t("Start"),
                          unit: "",
                          color: "chart3",
                          kind: "bar",
                        },
                        {
                          key: "end",
                          label: f.t("End"),
                          unit: "",
                          color: "charge",
                          kind: "bar",
                        },
                      ],
                    }),
                  ),
                ]
              : [],
            charges.length ? `${charges.length} ${f.t("charges")}` : null,
            f.t,
          ),
          panel(
            f.t("Charging advice"),
            [
              { kind: "note", role: "body", text: advice.advice },
              advice.detail
                ? { kind: "note", role: "body", text: advice.detail }
                : null,
              {
                kind: "note",
                role: "caption",
                text: f.t(
                  "TeslaMate sets the battery type in its car settings, under LFP battery.",
                ),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Charge level (%)"),
            [
              levelSeries.rows.length > 1 &&
                chartBlock(
                  buildChart({
                    title: f.t("Charge level"),
                    rows: levelSeries.rows,
                    xKey: "at",
                    xFormat: "day",
                    style,
                    left: "percent",
                    series: [
                      {
                        key: "level",
                        label: f.t("Level"),
                        unit: "%",
                        color: "chart1",
                        kind: "area",
                      },
                      ...(levelSeries.usableDiffers
                        ? [
                            {
                              key: "usable",
                              label: f.t("Usable"),
                              unit: "%",
                              color: "chart4" as const,
                            },
                          ]
                        : []),
                    ],
                  }),
                ),
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Time in each state"),
            stateTime.hours
              ? [
                  {
                    kind: "shares",
                    rows: stateTime.states.map((state) => ({
                      label: f.t(state.label),
                      share: state.share,
                      text: `${f.span(state.seconds / 60)} · ${percentText(state.share)}`,
                      color: "primary" as const,
                    })),
                  },
                  {
                    kind: "note",
                    role: "caption",
                    text: f.t("Online includes driving and charging."),
                  },
                ]
              : [],
            stateTime.hours
              ? f.t("{0} h recorded", f.number(stateTime.hours))
              : null,
            f.t,
          ),
          panel(
            f.t("Projected range ({0})", f.units.distance),
            [
              rangeByOutside.length > 1 &&
                chartBlock(
                  buildChart({
                    title: f.t("By outside temperature"),
                    caption: f.t(
                      "By outside temperature ({0})",
                      f.units.temperature,
                    ),
                    rows: rangeByOutside,
                    xKey: "temperature",
                    xFormat: "number",
                    xUnit: f.units.temperature,
                    style,
                    series: [
                      {
                        key: "range",
                        label: f.t("Range"),
                        unit: f.units.distance,
                        color: "chart1",
                      },
                    ],
                  }),
                ),
              rangeByBattery.length > 1 &&
                chartBlock(
                  buildChart({
                    title: f.t("By battery level"),
                    caption: f.t("By battery level (%)"),
                    rows: rangeByBattery,
                    xKey: "level",
                    xFormat: "percent",
                    style,
                    series: [
                      {
                        key: "range",
                        label: f.t("Range"),
                        unit: f.units.distance,
                        color: "chart1",
                      },
                    ],
                  }),
                ),
            ],
            "At 100%",
            f.t,
          ),
          panel(
            f.t("Idle drain"),
            drain
              ? [
                  {
                    kind: "stats",
                    stats: statsWithValue([
                      appStat(
                        f.t("Range lost"),
                        f.t(
                          "{0} {1}/day",
                          f.number(f.distanceValue(drain.kmPerDay) ?? 0, 1),
                          f.units.distance,
                        ),
                      ),
                      appStat(
                        f.t("Battery lost"),
                        f.t("{0}%/day", f.number(drain.levelPerDay, 1)),
                        { assessment: assessIdleLoss(drain.levelPerDay, f) },
                      ),
                      appStat(
                        f.t("Average power"),
                        drain.watts === null
                          ? "—"
                          : `${Math.round(drain.watts)} W`,
                        { assessment: assessIdlePower(drain.watts, f) },
                      ),
                      appStat(
                        f.t("Asleep"),
                        `${Math.round(drain.standby * 100)}%`,
                        {
                          assessment: assessAsleep(drain.standby, f.t),
                          detail: f.t("of {0} h parked", f.number(drain.hours)),
                        },
                      ),
                    ]),
                  },
                  {
                    kind: "table",
                    columns: [f.t("Parked"), f.t("Range lost"), f.t("Power")],
                    rows: idle.slice(0, idleRows).map((row) => {
                      const watts = idleWatts(row);
                      return {
                        key: String(row.start.getTime()),
                        cells: [
                          appValue(
                            `${f.day(row.start, now)} ${f.clock(row.start)}`,
                          ),
                          ...(row.rangeLostKm === null
                            ? [appValue(f.t(noRecordCell.text))]
                            : [
                                appValue(
                                  `${f.number(f.distanceValue(row.rangeLostKm) ?? 0, 1)} ${f.units.distance}`,
                                ),
                                watts === null
                                  ? appValue(f.t(noRecordCell.text))
                                  : appValue(
                                      `${f.number(watts)} W`,
                                      assessIdlePower(watts, f),
                                    ),
                              ]),
                        ],
                      };
                    }),
                  },
                ]
              : [],
            f.t("Parked for 6 hours or more"),
            f.t,
          ),
        ],
      },
    ],
  };
}
