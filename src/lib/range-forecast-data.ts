import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { database } from "./database";
import { lockHistory } from "./history/recorder";
import { parkingAnalysis } from "./parking-analysis";
import { parkingAnalysisQuery } from "./parking-analysis-sql";
import { rangeForecastQuery } from "./range-forecast-sql";
import { getEfficiencyRangeKind } from "./viewer";

export const forecastDrives = cache(async (carId: number, now: Date) => {
  await connection();
  return rangeForecastQuery(database(), {
    carId,
    now,
    kind: await getEfficiencyRangeKind(),
  });
});

export const parkingReport = cache(
  async (carId: number, now: Date, showLive: boolean) => {
    await connection();
    const observations = await parkingAnalysisQuery(database(), { carId, now });
    return parkingAnalysis(observations, {
      now,
      sentryEvents: showLive ? (lockHistory(carId, now.getTime()) ?? []) : [],
    });
  },
);
