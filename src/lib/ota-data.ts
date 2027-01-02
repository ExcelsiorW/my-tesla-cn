import "server-only";
import { connection } from "next/server";
import { cache } from "react";
import { database } from "./database";
import { otaBounds, otaComparison, type OtaWindow } from "./ota-comparison";
import { otaChargesQuery, otaDrivesQuery, otaUpdatesQuery } from "./ota-sql";
import { parkingAnalysisQuery } from "./parking-analysis-sql";
import { getEfficiencyRangeKind } from "./viewer";

export const otaReport = cache(
  async (carId: number, updateId: number, days: OtaWindow, now: Date) => {
    await connection();
    const sql = database();
    const [updates, kind] = await Promise.all([
      otaUpdatesQuery(sql, carId, updateId),
      getEfficiencyRangeKind(),
    ]);
    if (!updates) return null;
    const bounds = otaBounds({ ...updates, days, now });
    const to = bounds.afterEnd ?? bounds.beforeEnd;
    const [drives, charges, parking] = await Promise.all([
      otaDrivesQuery(sql, {
        carId,
        from: bounds.beforeStart,
        to,
        kind,
      }),
      otaChargesQuery(sql, { carId, from: bounds.beforeStart, to }),
      parkingAnalysisQuery(sql, { carId, now: to }),
    ]);
    return {
      update: updates.update,
      days,
      comparison: otaComparison({
        ...updates,
        drives,
        charges,
        parking,
        days,
        now,
      }),
    };
  },
);
