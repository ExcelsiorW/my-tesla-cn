import { batteryPage } from "@/lib/app/battery";
import { appContext, appJson, appNotFound } from "@/lib/app/request";
import {
  batteryChargesSummary,
  batteryChargingContext,
  batteryHistoryBundle,
  batteryNow,
  chargeLevelTrend,
  idlePeriods,
  levelTime,
  projectedRanges,
  stateTimes,
} from "@/lib/battery-data";
import { periodStart, readPeriod } from "@/lib/insights";
import { batteryHistoricalEstimates } from "@/lib/battery-history";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/app/cars/[carId]/battery">,
) {
  const context = await appContext(params);
  if (!context) return appNotFound();
  const { car, f, preferences, now } = context;
  const period = readPeriod(
    new URL(request.url).searchParams.get("period") ?? undefined,
    preferences.period,
  );
  const from = periodStart(period, now);
  const history = batteryHistoryBundle(car.id).then(async (bundle) => {
    const historical = batteryHistoricalEstimates(
      bundle.readings,
      bundle.usableKwhNew,
      now,
    );
    const first = historical[0]?.point;
    const last = historical.at(-1)?.point;
    const chargingContext =
      first && last
        ? await batteryChargingContext(car.id, first.at, last.at)
        : null;
    return {
      capacity: bundle.capacity,
      minimumKwh: bundle.minimumKwh,
      usableKwhNew: bundle.usableKwhNew,
      historical,
      chargingContext,
    };
  });
  const [
    { capacity, minimumKwh, usableKwhNew, historical, chargingContext },
    latest,
    summary,
    levels,
    idle,
    levelTrend,
    ranges,
    states,
  ] = await Promise.all([
    history,
    batteryNow(car.id),
    batteryChargesSummary(car.id, from),
    levelTime(car.id, from),
    idlePeriods(car.id, from),
    chargeLevelTrend(car.id, from),
    projectedRanges(car.id, from),
    stateTimes(car.id, from, now),
  ]);
  const { totals, levels: charges } = summary;
  return appJson(
    batteryPage(
      {
        capacity,
        historical,
        chargingContext,
        latest,
        totals,
        levels,
        charges,
        idle,
        minimumKwh,
        usableKwhNew,
        levelTrend,
        ranges,
        states,
        lfpBattery: car.lfpBattery,
      },
      period,
      f,
      now,
    ),
  );
}
