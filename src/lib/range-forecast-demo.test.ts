import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "bun:test";
import type postgres from "postgres";
import { capacityHistoryQuery } from "./battery-capacity-sql";
import { loadDemo } from "./demo/load";
import { batteryCapacity } from "./insights";
import { parkingAnalysis } from "./parking-analysis";
import { parkingAnalysisQuery } from "./parking-analysis-sql";
import { rangeForecast } from "./range-forecast";
import { rangeForecastQuery } from "./range-forecast-sql";
import { createSql } from "./sql-template";

test("forecasts and analyzes generated demo history through the actual schema", async () => {
  const db = new PGlite();
  try {
    await db.exec("set timezone = 'UTC'");
    const now = new Date("2026-10-01T12:00:00Z");
    await loadDemo(db, { now, days: 60, seed: 20261001 });
    const sql = createSql(
      async (text, params) => (await db.query(text, params)).rows as never,
    ) as unknown as postgres.Sql;
    const [history, drives, parking, snapshot] = await Promise.all([
      capacityHistoryQuery(sql, 2, "rated"),
      rangeForecastQuery(sql, { carId: 2, now, kind: "rated" }),
      parkingAnalysisQuery(sql, { carId: 2, now }),
      sql<{ at: Date; level: number; temperature: number }[]>`
        select date at time zone 'UTC' as at, usable_battery_level::int as level,
          outside_temp::float8 as temperature
        from positions where car_id = ${2} and usable_battery_level is not null
        order by date desc limit 1
      `,
    ]);
    const forecast = rangeForecast(drives, {
      now,
      batteryAt: snapshot[0].at,
      usableBatteryLevel: snapshot[0].level,
      temperatureC: snapshot[0].temperature,
      capacityKwh:
        batteryCapacity(history.capacity, history.usableKwhNew)?.nowKwh ?? null,
      reservePercent: 10,
    });
    expect(forecast.status).toBe("ready");
    expect(forecast.sampleCount).toBeGreaterThan(3);
    expect(forecast.overall?.rangeKm).toBeGreaterThan(0);
    expect(parkingAnalysis(parking, { now }).sampleCount).toBeGreaterThan(0);
  } finally {
    await db.close();
  }
}, 30_000);
