import { assessConsumption, ratedWhPerKm } from "../assessment";
import { tripsDayTotal } from "../day-total";
import type { DriveEnergy, DrivePoint } from "../drive-series";
import type { Formatter } from "../format";
import { tripMarkers } from "../map-points";
import type { Car, Drive } from "../queries";
import {
  stopDetail,
  stopsText,
  tripDestination,
  tripOrigin,
  tripSegments,
  tripSteps,
  tripSummary,
  type Trip,
} from "../trip";
import { levelsUsedText } from "../vehicle";
import { buildChart } from "./chart";
import type {
  AppChart,
  AppTarget,
  DriveDetail,
  DriveRow,
  DriveList,
  LngLat,
  TripDetail,
  TripStepRow,
} from "./contract";
import { spokenLabel } from "./spoken";
import { appStat, appValue, levelsText, statsWithValue } from "./values";

export const leftOpenNotice =
  "TeslaMate did not close this drive. This happens when TeslaMate restarts during a drive. The values come from the position records.";

function dotted(parts: (string | null | undefined | false)[]): string {
  return parts.filter(Boolean).join(" · ");
}

function tripTarget(trip: Trip): AppTarget {
  return trip.drives.length === 1
    ? { kind: "drive", id: trip.drives[0]!.id }
    : { kind: "trip", id: trip.id };
}

export function tripRow(
  trip: Trip,
  rated: number | null,
  f: Formatter,
): DriveRow {
  const summary = tripSummary(trip);
  const clock = f.clock(trip.startAt);
  const duration = f.duration(summary.totalMin);
  const title = tripDestination(trip).place;
  const subtitle = dotted([tripOrigin(trip, f.t), stopsText(summary, f.t)]);
  const distance = f.distance(summary.distanceKm);
  const consumption = appValue(
    f.efficiency(summary.consumptionWhPerKm),
    assessConsumption(summary.consumptionWhPerKm, rated, f, summary.distanceKm),
  );
  return {
    key: `trip-${trip.id}`,
    target: tripTarget(trip),
    clock,
    duration,
    title,
    subtitle,
    segments: tripSegments(trip),
    distance,
    consumption,
    label: spokenLabel(
      [clock, duration, title, subtitle, distance, consumption.text],
      f.language,
    ),
  };
}

export function driveList(
  trips: Trip[],
  car: Car,
  f: Formatter,
  now: Date,
): DriveList {
  const rated = ratedWhPerKm(car);
  const summaries = trips.map((trip) => ({ trip, summary: tripSummary(trip) }));
  const totalKm = summaries.reduce(
    (sum, { summary }) => sum + summary.distanceKm,
    0,
  );
  return {
    summary: trips.length
      ? [
          f.t(
            "{0} recent {1}",
            trips.length,
            f.t(trips.length === 1 ? "trip" : "trips"),
          ),
          f.distance(totalKm),
        ]
      : [],
    sections: f
      .groupByDay(summaries, ({ trip }) => trip.startAt, now)
      .map((group) => {
        const total = tripsDayTotal(
          group.items.map(({ summary }) => summary),
          f,
        );
        return {
          title: group.label,
          total,
          label: spokenLabel([group.label, ...total], f.language),
          rows: group.items.map(({ trip }) => tripRow(trip, rated, f)),
        };
      }),
  };
}

function driveCharts(series: DrivePoint[], f: Formatter): AppChart[] {
  const rows = series.map((point) => ({
    at: point.at,
    speed: f.speedValue(point.speedKmh),
    power: point.powerKw,
    elevation: f.elevationValue(point.elevationM),
    battery: point.battery,
  }));
  const common = {
    rows,
    xKey: "at",
    xFormat: "clock" as const,
    style: f.chartStyle,
  };
  return [
    buildChart({
      ...common,
      title: f.t("Speed and power"),
      left: "zero",
      series: [
        {
          key: "speed",
          label: f.t("Speed"),
          unit: f.units.speed,
          color: "chart1",
          kind: "area",
        },
        {
          key: "power",
          label: f.t("Power"),
          unit: "kW",
          color: "chart4",
          axis: "right",
        },
      ],
    }),
    buildChart({
      ...common,
      title: f.t("Elevation ({0})", f.units.elevation),
      series: [
        {
          key: "elevation",
          label: f.t("Elevation"),
          unit: f.units.elevation,
          color: "chart3",
          kind: "area",
        },
      ],
    }),
    buildChart({
      ...common,
      title: f.t("Battery (%)"),
      leftFormat: "percent",
      series: [
        { key: "battery", label: f.t("Battery"), unit: "%", color: "chart2" },
      ],
    }),
  ].filter((chart): chart is AppChart => chart !== null);
}

export function driveDetail(
  found: {
    drive: Drive;
    route: LngLat[];
    series: DrivePoint[];
    energy: DriveEnergy;
  },
  car: Car,
  f: Formatter,
  now: Date,
  showMaps: boolean,
): DriveDetail {
  const { drive, route, series, energy } = found;
  const hasSeries = series.length > 1;
  return {
    title: drive.to,
    subtitle: dotted([
      f.t("from {0}", drive.from),
      f.t(
        "{0} {1} to {2}",
        f.day(drive.startAt, now),
        f.clock(drive.startAt),
        f.clock(drive.endAt),
      ),
      drive.outsideTempAvg !== null &&
        f.t("{0} outside", f.temperature(drive.outsideTempAvg)),
    ]),
    notice: drive.leftOpen ? f.t(leftOpenNotice) : null,
    stats: statsWithValue([
      appStat(f.t("Distance"), f.distance(drive.distanceKm)),
      appStat(f.t("Duration"), f.duration(drive.durationMin)),
      appStat(f.t("Consumption"), f.efficiency(drive.efficiencyWhPerKm), {
        assessment: assessConsumption(
          drive.efficiencyWhPerKm,
          ratedWhPerKm(car),
          f,
          drive.distanceKm,
        ),
      }),
      appStat(f.t("Battery"), levelsText(drive.startLevel, drive.endLevel), {
        detail: levelsUsedText(drive.startLevel, drive.endLevel, f.t),
      }),
      appStat(f.t("Top speed"), f.speed(drive.speedMaxKmh)),
      appStat(
        f.t("Peak power"),
        drive.powerMaxKw === null ? "—" : `${drive.powerMaxKw} kW`,
        {
          detail:
            drive.powerMinKw !== null && drive.powerMinKw < 0
              ? f.t("Regen up to {0} kW", -drive.powerMinKw)
              : null,
        },
      ),
      appStat(
        f.t("Energy recovered"),
        hasSeries ? f.energyFine(energy.recoveredKwh) : "—",
        {
          detail: hasSeries
            ? f.t("{0} used", f.energyFine(energy.usedKwh))
            : null,
        },
      ),
      appStat(f.t("Climb"), f.elevation(drive.ascentM), {
        detail:
          drive.descentM !== null
            ? f.t("{0} descent", f.elevation(drive.descentM))
            : null,
      }),
    ]),
    charts: hasSeries ? driveCharts(series, f) : [],
    route: showMaps && route.length > 1 ? route : null,
    gpxPath: `/api/cars/${car.id}/drives/${drive.id}.gpx`,
  };
}

export function tripDetail(
  trip: Trip,
  routes: Map<number, LngLat[]>,
  car: Car,
  f: Formatter,
  now: Date,
  showMaps: boolean,
): TripDetail {
  const summary = tripSummary(trip);
  return {
    title: tripDestination(trip).place,
    subtitle: dotted([
      tripOrigin(trip, f.t),
      f.t(
        "{0} {1} to {2}",
        f.day(trip.startAt, now),
        f.clock(trip.startAt),
        f.clock(trip.endAt),
      ),
    ]),
    stats: statsWithValue([
      appStat(f.t("Distance"), f.distance(summary.distanceKm), {
        detail: `${summary.legs} ${f.t(summary.legs === 1 ? "drive" : "drives")}`,
      }),
      appStat(f.t("Duration"), f.duration(summary.totalMin), {
        detail: f.t("{0} driving", f.duration(summary.drivingMin)),
      }),
      appStat(f.t("Stopped"), f.duration(summary.stoppedMin), {
        detail: stopsText(summary, f.t),
      }),
      appStat(f.t("Consumption"), f.efficiency(summary.consumptionWhPerKm), {
        assessment: assessConsumption(
          summary.consumptionWhPerKm,
          ratedWhPerKm(car),
          f,
          summary.distanceKm,
        ),
      }),
      appStat(f.t("Battery"), levelsText(summary.startLevel, summary.endLevel)),
      appStat(f.t("Energy used"), f.energy(summary.energyUsedKwh), {
        detail:
          summary.charges > 0
            ? f.t("+{0} added", f.energy(summary.energyAddedKwh))
            : null,
      }),
      appStat(f.t("Charging cost"), f.cost(summary.cost)),
      appStat(f.t("Average speed"), f.speed(summary.movingSpeedKmh), {
        detail:
          summary.speedMaxKmh === null
            ? null
            : f.t("Top {0}", f.speed(summary.speedMaxKmh)),
      }),
    ]),
    steps: tripSteps(trip).map((step): TripStepRow => {
      if (step.kind === "leg") {
        const { leg } = step;
        const clock = f.clock(step.at);
        const title = `${leg.from} → ${leg.to}`;
        const detail = dotted([
          f.distance(leg.distanceKm),
          f.duration(leg.durationMin),
          f.efficiency(leg.consumptionWhPerKm),
        ]);
        return {
          key: `leg-${leg.driveId}`,
          kind: "drive",
          clock,
          title,
          detail,
          target: { kind: "drive", id: leg.driveId },
          label: spokenLabel([clock, title, detail], f.language),
        };
      }
      const { stop } = step;
      const [charge] = stop.charges;
      const clock = f.clock(step.at);
      const detail = stopDetail(stop, f);
      return {
        key: `stop-${step.at.getTime()}`,
        kind: stop.charged ? "charge" : "stop",
        clock,
        title: stop.place,
        detail,
        target: charge ? { kind: "charge", id: charge.id } : null,
        label: spokenLabel([clock, stop.place, detail], f.language),
      };
    }),
    routes: showMaps
      ? trip.drives.flatMap((drive) => {
          const route = routes.get(drive.id);
          return route && route.length > 1 ? [route] : [];
        })
      : null,
    markers: showMaps ? tripMarkers(trip, routes, f) : null,
  };
}
