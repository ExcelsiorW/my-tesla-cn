import type { ChargeTypeTotals, DcCurve } from "../charge-insights-data";
import {
  chargeInsightTotals,
  costPerKwh,
  curveLabels,
  curveRows,
} from "../charge-insights";
import {
  chargeHistory,
  chargeLegs,
  chargeTime,
  chargeTimeHistoryDays,
  type LevelTime,
} from "../charge-time";
import type { Formatter } from "../format";
import type { PeriodId } from "../insights";
import type { ChargingPlace } from "../places-data";
import { buildChart } from "./chart";
import type {
  AppBlock,
  AppRecord,
  ChartColor,
  ChartDash,
  InsightPage,
} from "./contract";
import { chartBlock, panel, periodChoices, periodLabel } from "./panels";
import { heatmap } from "./stats";
import { appStat, appValue, noRecordCell, statsWithValue } from "./values";

export type ChargingInsightsInput = {
  types: ChargeTypeTotals[];
  starts: { weekday: number; hour: number; drives: number }[];
  curves: DcCurve[];
  places: ChargingPlace[];
  drivenKm: number;
  levelTimes: LevelTime[];
  batteryLevel: number | null;
};

const curveColors: ChartColor[] = [
  "charge",
  "chart1",
  "chart4",
  "chart3",
  "chart5",
  "chart2",
];

const laterCurveDashes: ChartDash[] = ["dashed", "dotted", "dashDot"];

function curveDash(index: number): ChartDash | undefined {
  return index === 0
    ? undefined
    : laterCurveDashes[(index - 1) % laterCurveDashes.length];
}

function plural(
  count: number,
  one: string,
  many: string,
  f: Formatter,
): string {
  return `${count} ${f.t(count === 1 ? one : many)}`;
}

function typeStat(
  label: string,
  totals: ChargeTypeTotals | undefined,
  f: Formatter,
) {
  const perKwh = totals ? costPerKwh(totals.cost, totals.costedKwh) : null;
  return appStat(label, f.energy(totals?.addedKwh ?? 0), {
    detail: [
      plural(totals?.sessions ?? 0, "session", "sessions", f),
      totals && totals.cost !== null ? f.cost(totals.cost) : null,
      perKwh === null ? null : f.t("{0} per kWh", f.cost(perKwh)),
    ]
      .filter(Boolean)
      .join(" · "),
  });
}

function chargeTimeBlocks(
  label: string,
  fast: boolean,
  input: ChargingInsightsInput,
  f: Formatter,
): AppBlock[] {
  const history = chargeHistory(input.levelTimes, fast);
  if (!history) return [];
  return [
    {
      kind: "note",
      role: "heading",
      text: f.t(
        "{0}: {1}, {2}% to {3}%",
        label,
        plural(history.sessions, "charge", "charges", f),
        history.from,
        history.to,
      ),
    },
    {
      kind: "table",
      columns: [f.t("Levels"), f.t("Typical"), f.t("Slow")],
      rows: chargeLegs(input.batteryLevel).map((leg) => {
        const time = chargeTime(input.levelTimes, fast, leg);
        return {
          key: `${fast ? "dc" : "ac"}-${leg.from}-${leg.to}`,
          cells: [
            appValue(
              `${leg.from}% → ${leg.to}%${leg.current ? f.t(" (now)") : ""}`,
            ),
            ...(time
              ? [
                  appValue(f.duration(time.typicalMin)),
                  appValue(f.duration(time.slowMin)),
                ]
              : [appValue(f.t(noRecordCell.text))]),
          ],
        };
      }),
    },
  ];
}

function placeRecord(place: ChargingPlace, f: Formatter): AppRecord {
  const perKwh = costPerKwh(place.cost, place.addedKwh);
  return {
    key: place.key,
    rank: null,
    title: place.label,
    badge: place.fast ? "DC" : "AC",
    value: f.energy(place.addedKwh),
    detail: [
      plural(place.sessions, "session", "sessions", f),
      perKwh === null ? null : f.t("{0} per kWh", f.cost(perKwh)),
      place.cost === null ? null : f.cost(place.cost),
    ]
      .filter(Boolean)
      .join(" · "),
    note: null,
    bar: null,
    target: null,
    links: [],
  };
}

export function chargingInsightsPage(
  input: ChargingInsightsInput,
  period: PeriodId,
  sundayFirst: boolean,
  f: Formatter,
): InsightPage {
  const totals = chargeInsightTotals(input.types, input.drivenKm);
  const hundred = f.units.distance === "mi" ? 160.9344 : 100;
  const curves = curveRows(input.curves);
  const curveNames = curveLabels(curves.keys, f.date, f.clock);
  const base = {
    title: f.t("Charging insights"),
    subtitle: periodLabel(period, f),
    period,
    periods: periodChoices(f),
  };
  if (totals.sessions === 0) {
    return {
      ...base,
      hero: [],
      heroBlocks: [{ kind: "note", text: f.t("No charge in this period.") }],
      sections: [],
    };
  }
  return {
    ...base,
    hero: statsWithValue([
      appStat(f.t("Sessions"), String(totals.sessions)),
      appStat(f.t("Energy added"), `${f.number(totals.addedKwh)} kWh`),
      appStat(
        f.t("Cost per kWh"),
        totals.perKwh === null ? "—" : f.cost(totals.perKwh),
        {
          detail:
            totals.cost === null
              ? null
              : f.t("{0} in total", f.cost(totals.cost)),
        },
      ),
      appStat(
        f.t("Cost per 100 {0}", f.units.distance),
        totals.perKm === null ? "—" : f.cost((totals.perKm * hundred) / 100),
        { detail: f.t("{0} driven", f.distance(input.drivenKm)) },
      ),
    ]),
    heroBlocks: [
      {
        kind: "stats",
        stats: [
          typeStat(f.t("AC charging"), totals.ac, f),
          typeStat(f.t("DC fast charging"), totals.dc, f),
        ],
      },
    ],
    sections: [
      {
        title: null,
        subtitle: null,
        period: false,
        panels: [
          panel(
            f.t("DC charging curves (kW)"),
            [
              curves.keys.length > 0
                ? chartBlock(
                    buildChart({
                      title: f.t("DC curves"),
                      rows: curves.rows,
                      xKey: "level",
                      xFormat: "percent",
                      style: f.chartStyle,
                      left: "zero",
                      series: curves.keys.map((key, index) => ({
                        key: key.key,
                        label: curveNames[index]!,
                        unit: "kW",
                        color: curveColors[index % curveColors.length]!,
                        dash: curveDash(index),
                      })),
                    }),
                  )
                : {
                    kind: "note",
                    text: f.t("No DC fast charge in this period."),
                  },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Charging time, last {0} years", chargeTimeHistoryDays / 365),
            [
              ...chargeTimeBlocks(f.t("DC fast charging"), true, input, f),
              ...chargeTimeBlocks(f.t("AC charging"), false, input, f),
              input.levelTimes.length > 0 && {
                kind: "note",
                role: "caption",
                text: f.t(
                  "The time that past charges spent at each battery percent. The slow time fits a cold battery or a busy charger.",
                ),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("When the car charges"),
            [heatmap(input.starts, sundayFirst, f, "charges")],
            f.t("Charge starts"),
            f.t,
          ),
          panel(
            f.t("Top charging places"),
            [
              input.places.length > 0 && {
                kind: "records",
                rows: input.places.map((place) => placeRecord(place, f)),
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
