import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type postgres from "postgres";
import { demoSchema } from "./demo/schema";
import { rangeForecastQuery } from "./range-forecast-sql";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;
const now = new Date("2027-01-01T00:00:00Z");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(demoSchema);
  await db.exec(`
    set timezone = 'UTC';
    insert into cars (id, eid, vid, vin, settings_id, efficiency, inserted_at, updated_at)
      values (1, 1, 1, 'a', 1, 0.2, now(), now()), (2, 2, 2, 'b', 2, 0.2, now(), now());
    insert into positions (id, car_id, date, latitude, longitude, battery_level, usable_battery_level)
      values (1, 1, '2026-12-30 00:00', 0, 0, 80, 80),
        (2, 1, '2026-12-30 00:30', 0, 0, 70, 70),
        (3, 1, '2026-12-30 00:30', 0, 0, 70, 60);
    insert into drives (id, car_id, start_date, end_date, start_position_id, end_position_id,
      distance, start_rated_range_km, end_rated_range_km, start_ideal_range_km, end_ideal_range_km, outside_temp_avg)
    values
      (1, 1, '2026-12-30 00:00', '2026-12-30 00:30', 1, 2, 20, 300, 280, 350, 320, 10),
      (2, 1, '2026-12-30 01:00', '2026-12-30 01:30', 1, 3, 20, 300, 280, 350, 320, 10),
      (3, 1, '2026-12-30 02:00', null, 1, 2, 20, 300, 280, 350, 320, 10),
      (4, 1, '2026-09-30 00:00', '2026-09-30 00:30', 1, 2, 20, 300, 280, 350, 320, 10),
      (5, 2, '2026-12-30 00:00', '2026-12-30 00:30', null, null, 20, 300, 280, 350, 320, 10),
      (6, 1, '2027-01-02 00:00', '2027-01-02 00:30', null, null, 20, 300, 280, 350, 320, 10);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

test("reads only completed, in-window drives for one car and honors the energy range basis", async () => {
  const rated = await rangeForecastQuery(sql, { carId: 1, now, kind: "rated" });
  const ideal = await rangeForecastQuery(sql, { carId: 1, now, kind: "ideal" });
  expect(rated).toHaveLength(1);
  expect(rated[0]).toMatchObject({
    endAt: new Date("2026-12-30T00:30:00Z"),
    distanceKm: 20,
    durationMin: 30,
    energyKwh: 4,
    outsideTempC: 10,
  });
  expect(ideal[0].energyKwh).toBe(6);
  expect(
    await rangeForecastQuery(sql, { carId: 99, now, kind: "rated" }),
  ).toHaveLength(0);
});
