import "server-only";
import { cacheLife } from "next/cache";
import type { DayRecords } from "./timeline-data";
import type { RangeKind } from "./range-columns";
import { capacityHistoryQuery } from "./battery-capacity-sql";
import { connection } from "next/server";
import { batteryHistoryBundle, capacityHistory } from "./battery-data";
import { batteryHistoricalEstimates } from "./battery-history";
import { briefingQuery } from "./briefing-sql";
import { briefingPeriod, type ReportWindow } from "./briefing-period";
import { reportCard, reportPage, todayLine } from "./briefing";
import {
  forecastCard,
  parkingCard,
  periodObservations,
  reserveChoice,
} from "./briefing-vehicle";
import { database } from "./database";
import type { Formatter } from "./format";
import { batteryCapacity } from "./insights";
import { carSnapshot, type CarSnapshot } from "./queries";
import { rangeForecast, type ForecastDrive } from "./range-forecast";
import { forecastDrives, parkingReport } from "./range-forecast-data";
import {
  getChargePrices,
  getEfficiencyRangeKind,
  getRangeKind,
  getPreferences,
} from "./viewer";

async function reports(carId: number, timeZone: string) {
  await connection();
  const [kind, prices] = await Promise.all([
    getEfficiencyRangeKind(),
    getChargePrices(),
  ]);
  return (window: ReportWindow) =>
    briefingQuery(database(), { carId, timeZone, window, prices, kind });
}

type Capacity = Pick<
  Awaited<ReturnType<typeof capacityHistory>>,
  "capacity" | "usableKwhNew"
>;

function nowKwh(history: Capacity) {
  return (
    batteryCapacity(history.capacity, history.usableKwhNew)?.nowKwh ?? null
  );
}

export async function overviewCapacity(carId: number, kind: RangeKind) {
  "use cache";
  cacheLife("minutes");
  return nowKwh(await capacityHistoryQuery(database(), carId, kind));
}

async function prediction(
  carId: number,
  snapshot: CarSnapshot,
  now: Date,
  reservePercent: number,
  capacity?: number | null | Promise<number | null>,
  drives?: ForecastDrive[] | Promise<ForecastDrive[]> | null,
) {
  const [forecast, capacityKwh] = await Promise.all([
    drives === undefined ? forecastDrives(carId, now) : (drives ?? []),
    capacity === undefined ? capacityHistory(carId).then(nowKwh) : capacity,
  ]);
  return rangeForecast(forecast, {
    usableBatteryLevel: snapshot.usableBatteryLevel,
    batteryAt: snapshot.batteryAt,
    capacityKwh,
    reservePercent,
    temperatureC: snapshot.outsideTemp,
    now,
  });
}

export type OverviewBriefInputs = {
  drives?: ForecastDrive[] | Promise<ForecastDrive[]> | null;
  capacityKwh?: number | null | Promise<number | null>;
};

export async function overviewBrief(
  carId: number,
  snapshot: CarSnapshot,
  now: Date,
  f: Formatter,
  today: DayRecords | null,
  start: Date,
  existing?: Capacity,
  inputs: OverviewBriefInputs = {},
) {
  const { t } = f;
  const capacity =
    inputs.capacityKwh !== undefined
      ? inputs.capacityKwh
      : existing
        ? nowKwh(existing)
        : getRangeKind().then((kind) => overviewCapacity(carId, kind));
  const forecast = await prediction(
    carId,
    snapshot,
    now,
    10,
    capacity,
    inputs.drives,
  );
  const parts: string[] = [];
  if (forecast.overall)
    parts.push(
      t("Estimated {0} with 10% reserve", f.distance(forecast.overall.rangeKm)),
    );
  if (today) parts.push(todayLine(today, start, now, f));
  return {
    title: t("Driving reports"),
    subtitle:
      parts.join(" · ") || t("Range, parked drain and calendar reports"),
  };
}

async function monthlyEstimates(carId: number, now: Date) {
  const bundle = await batteryHistoryBundle(carId);
  return batteryHistoricalEstimates(
    bundle.readings,
    bundle.usableKwhNew,
    now,
  ).map(({ estimate }) => estimate);
}

export async function loadBriefing(
  carId: number,
  now: Date,
  f: Formatter,
  query: { period?: string; day?: string; reserve?: string },
) {
  const [read, preferences] = await Promise.all([
    reports(carId, f.timeZone),
    getPreferences(),
  ]);
  const dates = briefingPeriod(
    now,
    f.timeZone,
    preferences.weekStart,
    query.period,
    query.day,
  );
  const live = dates.period === "day" && dates.ongoing;
  const [current, prior, yearAgo, forecast, parking, history] =
    await Promise.all([
      read(dates.current),
      read(dates.prior),
      dates.yearAgo ? read(dates.yearAgo) : [],
      live
        ? carSnapshot(carId).then(async (snapshot) =>
            forecastCard(
              await prediction(
                carId,
                snapshot,
                now,
                reserveChoice(query.reserve),
              ),
              snapshot.outsideTemp,
              f,
            ),
          )
        : null,
      live || dates.period !== "day"
        ? parkingReport(
            carId,
            dates.ongoing ? now : new Date(dates.current.end.getTime() - 1),
            live && preferences.overview.live,
          )
        : null,
      dates.period === "month" ? monthlyEstimates(carId, now) : null,
    ]);
  const report = reportCard(dates, current, prior, yearAgo, f);
  if (!live && parking)
    report.notes.push(
      ...periodObservations(dates.current, parking, history, f),
    );
  return reportPage(
    dates,
    report,
    forecast,
    live && parking ? parkingCard(parking, f) : null,
    f,
    current,
  );
}
