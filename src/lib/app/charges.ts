import { assessChargingEfficiency, assessVoltage } from "../assessment";
import type { ChargeSession, CurvePoint } from "../charge-data";
import { chargeFigures, powerByLevel } from "../charge-figures";
import { chargesDayTotal } from "../day-total";
import type { Formatter } from "../format";
import type { Charge } from "../queries";
import { ongoingText } from "../vehicle";
import { buildChart } from "./chart";
import type {
  AppChart,
  ChargeDetail,
  ChargeList,
  ChargeRow,
  LevelRange,
} from "./contract";
import { spokenLabel } from "./spoken";
import { appStat, levelsText, statsWithValue } from "./values";

export const unclosedNotice =
  "TeslaMate did not close this charge. This happens when TeslaMate restarts during a charge. The values come from the charge records.";

function levelsOf(start: number | null, end: number | null): LevelRange | null {
  return start === null || end === null ? null : { start, end };
}

export function chargeRow(charge: Charge, f: Formatter): ChargeRow {
  const clock = f.clock(charge.startAt);
  const duration = charge.endAt ? f.duration(charge.durationMin) : f.t("Now");
  const detail = [
    charge.startLevel !== null && charge.endLevel !== null
      ? levelsText(charge.startLevel, charge.endLevel)
      : charge.endAt
        ? "—"
        : null,
    charge.maxPowerKw
      ? f.t("up to {0} kW", Math.round(charge.maxPowerKw))
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const energy =
    charge.energyAddedKwh === null && !charge.endAt
      ? null
      : `+${f.energy(charge.energyAddedKwh)}`;
  const cost = charge.cost === null ? null : f.cost(charge.cost);
  return {
    key: `charge-${charge.id}`,
    id: charge.id,
    clock,
    duration,
    place: charge.place,
    fast: charge.fastCharger,
    detail,
    levels: levelsOf(charge.startLevel, charge.endLevel),
    energy,
    cost,
    label: spokenLabel(
      [
        clock,
        duration,
        charge.place,
        charge.fastCharger ? "DC" : "AC",
        detail,
        energy ?? f.t(ongoingText),
        cost,
      ],
      f.language,
    ),
  };
}

export function chargeList(
  charges: Charge[],
  f: Formatter,
  now: Date,
): ChargeList {
  const totalKwh = charges.reduce(
    (sum, charge) => sum + (charge.energyAddedKwh ?? 0),
    0,
  );
  const costs = charges.flatMap((charge) =>
    charge.cost === null ? [] : [charge.cost],
  );
  return {
    summary: charges.length
      ? [
          f.t(
            "{0} recent {1}",
            charges.length,
            f.t(charges.length === 1 ? "charge" : "charges"),
          ),
          f.t("{0} added", f.energy(totalKwh)),
          ...(costs.length
            ? [
                f.t(
                  "{0} spent",
                  f.cost(costs.reduce((sum, cost) => sum + cost, 0)),
                ),
              ]
            : []),
        ]
      : [],
    sections: f
      .groupByDay(charges, (charge) => charge.startAt, now)
      .map((group) => {
        const total = chargesDayTotal(group.items, f);
        return {
          title: group.label,
          total,
          label: spokenLabel([group.label, ...total], f.language),
          rows: group.items.map((charge) => chargeRow(charge, f)),
        };
      }),
  };
}

function chargeCharts(curve: CurvePoint[], f: Formatter): AppChart[] {
  const style = f.chartStyle;
  const timeRows = curve.map((point) => ({
    at: point.at,
    battery: point.level,
    power: point.power,
    voltage: point.voltage,
    current: point.current,
  }));
  return [
    buildChart({
      title: f.t("Power by battery level (kW)"),
      rows: powerByLevel(curve),
      xKey: "level",
      xFormat: "percent",
      style,
      left: "zero",
      series: [
        {
          key: "power",
          label: f.t("Power"),
          unit: "kW",
          color: "charge",
          kind: "area",
          digits: 1,
        },
      ],
    }),
    buildChart({
      title: f.t("Battery and power"),
      rows: timeRows,
      xKey: "at",
      xFormat: "clock",
      style,
      left: "percent",
      leftFormat: "percent",
      right: "zero",
      series: [
        {
          key: "battery",
          label: f.t("Battery"),
          unit: "%",
          color: "chart1",
          kind: "area",
        },
        {
          key: "power",
          label: f.t("Power"),
          unit: "kW",
          color: "charge",
          axis: "right",
          digits: 1,
        },
      ],
    }),
    buildChart({
      title: f.t("Voltage and current"),
      rows: timeRows,
      xKey: "at",
      xFormat: "clock",
      style,
      right: "zero",
      series: [
        { key: "voltage", label: f.t("Voltage"), unit: "V", color: "chart4" },
        {
          key: "current",
          label: f.t("Current"),
          unit: "A",
          color: "chart1",
          axis: "right",
          digits: 1,
        },
      ],
    }),
  ].filter((chart): chart is AppChart => chart !== null);
}

export function chargeDetail(
  session: ChargeSession,
  curve: CurvePoint[],
  fullAt: Date | null,
  f: Formatter,
  now: Date,
  showMaps: boolean,
): ChargeDetail {
  const figures = chargeFigures(session, f);
  const { breakdown, rangeAdded, levelsAdded } = figures;
  const ongoing = session.endAt === null;
  const missing = ongoing ? f.t(ongoingText) : "—";
  const added = session.energyAddedKwh;
  return {
    title: session.place,
    kind: figures.kind,
    fast: session.fast,
    subtitle: session.endAt
      ? f.t(
          "{0} {1} to {2}",
          f.day(session.startAt, now),
          f.clock(session.startAt),
          f.clock(session.endAt),
        )
      : f.t(
          "{0} {1} · charging now",
          f.day(session.startAt, now),
          f.clock(session.startAt),
        ),
    fullAt: fullAt ? fullAt.toISOString() : null,
    notice: session.unclosed ? f.t(unclosedNotice) : null,
    hero: statsWithValue([
      appStat(
        f.t("Energy added"),
        added === null ? missing : `+${f.number(added, 1)} kWh`,
      ),
      appStat(
        f.t("Range added"),
        rangeAdded === null
          ? missing
          : `+${f.number(Math.round(rangeAdded))} ${f.units.distance}`,
      ),
      appStat(
        f.t("Peak power"),
        session.maxPowerKw === null
          ? "—"
          : `${Math.round(session.maxPowerKw)} kW`,
      ),
      appStat(
        f.t("Duration"),
        session.durationMin === null
          ? missing
          : f.duration(session.durationMin),
      ),
    ]),
    levels: levelsOf(session.startLevel, session.endLevel),
    stats: statsWithValue([
      appStat(
        f.t("Average power"),
        figures.averagePower === null
          ? missing
          : `${f.number(figures.averagePower, 1)} kW`,
      ),
      appStat(
        f.t("Charging efficiency"),
        figures.efficiency === null
          ? missing
          : `${Math.round(figures.efficiency)}%`,
        {
          assessment: assessChargingEfficiency(
            figures.efficiency,
            session.fast,
            f.t,
          ),
          detail: session.energyUsedKwh
            ? f.t(
                "{0} kWh from the charger",
                f.number(session.energyUsedKwh, 1),
              )
            : null,
        },
      ),
      appStat(
        f.t("Cost"),
        session.cost === null ? missing : f.cost(session.cost),
        {
          detail:
            session.cost !== null
              ? figures.costSource
              : ongoing
                ? null
                : f.t("Set a price in Settings on the web"),
        },
      ),
      appStat(
        f.t("Voltage"),
        session.avgVoltage === null
          ? "—"
          : `${Math.round(session.avgVoltage)} V`,
        {
          assessment: assessVoltage(session.avgVoltage, session.fast, f.t),
          detail:
            session.maxCurrent === null
              ? null
              : f.t("up to {0} A", Math.round(session.maxCurrent)),
        },
      ),
      ...(figures.cable ? [appStat(f.t("Cable"), figures.cable)] : []),
      ...(figures.batteryHeater
        ? [appStat(f.t("Battery heater"), figures.batteryHeater)]
        : []),
    ]),
    cost: breakdown
      ? {
          note:
            [
              figures.tariff &&
                f.t("The price at this place: {0}.", figures.tariff),
              figures.estimatedFrom === "settings" &&
                f.t("Change the price in Settings on the web."),
              figures.estimatedFrom === "geofence" &&
                f.t("Change it in the geofence in TeslaMate."),
            ]
              .filter(Boolean)
              .join(" ") || null,
          stats: statsWithValue([
            appStat(
              f.t("Energy billed"),
              session.billedKwh === null
                ? "—"
                : `${f.number(session.billedKwh, 1)} kWh`,
              { detail: f.t("From the charger") },
            ),
            appStat(f.t("Price per kWh"), f.cost(breakdown.perKwhBilled), {
              detail: figures.perKwhSource,
            }),
            appStat(
              f.t("Per kWh in the battery"),
              f.cost(breakdown.perKwhAdded),
              {
                detail:
                  added === null
                    ? null
                    : f.t("{0} kWh stored", f.number(added, 1)),
              },
            ),
            appStat(f.t("Charging losses"), f.cost(breakdown.lossCost), {
              detail:
                breakdown.lossKwh === null
                  ? null
                  : f.t("{0} kWh not stored", f.number(breakdown.lossKwh, 1)),
            }),
            appStat(
              f.t("Per 100 {0} of range", f.units.distance),
              f.cost(breakdown.per100Range),
              {
                detail:
                  rangeAdded === null
                    ? null
                    : f.t(
                        "{0} {1} added",
                        f.number(Math.round(rangeAdded)),
                        f.units.distance,
                      ),
              },
            ),
            appStat(f.t("Per 1% of battery"), f.cost(breakdown.perLevel), {
              detail:
                levelsAdded === null ? null : f.t("{0}% added", levelsAdded),
            }),
          ]),
        }
      : null,
    charts: chargeCharts(curve, f),
    location:
      showMaps && session.latitude !== null && session.longitude !== null
        ? { latitude: session.latitude, longitude: session.longitude }
        : null,
    previousId: session.previousId,
    nextId: session.nextId,
  };
}
