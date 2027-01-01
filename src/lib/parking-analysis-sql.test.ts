import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type postgres from "postgres";
import { demoSchema } from "./demo/schema";
import { parkingAnalysis } from "./parking-analysis";
import { parkingAnalysisQuery } from "./parking-analysis-sql";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;
const now = new Date("2027-01-01T00:00:00Z");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(demoSchema);
  await db.exec(`
    set timezone = 'UTC';
    insert into positions (id, car_id, date, latitude, longitude, battery_level, odometer)
    values
      (1, 1, '2026-12-01 00:00', 0, 0, 80, 100),
      (2, 1, '2026-12-01 01:00', 0, 0, 80, 105),
      (3, 1, '2026-12-02 01:00', 0, 0, 79, 105),
      (4, 1, '2026-12-02 02:00', 0, 0, 79, 110),
      (5, 1, '2026-12-03 02:00', 0, 0, 78, 110),
      (6, 1, '2026-12-03 03:00', 0, 0, 78, 115),
      (7, 1, '2026-12-04 03:00', 0, 0, 75, 115),
      (8, 1, '2026-12-05 04:00', 0, 0, 88, 115),
      (9, 1, '2026-12-05 05:00', 0, 0, 87, 120),
      (10, 1, '2026-12-06 05:00', 0, 0, 86, 120);
    insert into drives (id, car_id, start_date, end_date, start_position_id, end_position_id, start_km, end_km)
    values
      (1, 1, '2026-12-01 00:00', '2026-12-01 01:00', 1, 2, 100, 105),
      (2, 1, '2026-12-02 01:00', '2026-12-02 02:00', 3, 4, 105, 110),
      (3, 1, '2026-12-03 02:00', '2026-12-03 03:00', 5, 6, 110, 115),
      (4, 1, '2026-12-05 04:00', '2026-12-05 05:00', 8, 9, 115, 120);
    insert into charging_processes (id, car_id, position_id, start_date, end_date, start_battery_level, end_battery_level)
      values (1, 1, 7, '2026-12-04 03:00', '2026-12-04 04:00', 75, 90);
    insert into states (id, car_id, state, start_date, end_date)
    values
      (1, 1, 'asleep', '2026-12-01 01:00', '2026-12-01 13:00'),
      (2, 1, 'offline', '2026-12-01 13:00', '2026-12-01 19:00'),
      (3, 1, 'online', '2026-12-01 19:00', '2026-12-01 22:00'),
      (4, 2, 'asleep', '2026-12-01 01:00', '2026-12-02 01:00');
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

test("uses complete activity boundaries, the latest stationary observation and distinct states", async () => {
  const rows = await parkingAnalysisQuery(sql, { carId: 1, now });
  expect(rows).toHaveLength(5);
  expect(rows[0]).toMatchObject({
    start: new Date("2026-12-05T05:00:00Z"),
    end: new Date("2026-12-06T05:00:00Z"),
    startLevel: 87,
    endLevel: 86,
    durationS: 86_400,
  });
  expect(rows[4]).toMatchObject({
    start: new Date("2026-12-01T01:00:00Z"),
    end: new Date("2026-12-02T01:00:00Z"),
    startLevel: 80,
    endLevel: 79,
    asleepS: 43_200,
    offlineS: 21_600,
    onlineS: 10_800,
  });
  const analysis = parkingAnalysis(rows, { now });
  expect(analysis.status).toBe("insufficient-history");
  expect(await parkingAnalysisQuery(sql, { carId: 2, now })).toHaveLength(0);
});

test("does not construct a parked period inside an open or overlapping drive", async () => {
  await db.exec(`begin;
    insert into positions (id, car_id, date, latitude, longitude, battery_level, odometer)
      values (11, 1, '2026-12-07 00:00', 0, 0, 85, 120),
        (12, 1, '2026-12-08 00:00', 0, 0, 84, 125);
    insert into drives (id, car_id, start_date, end_date, start_position_id, end_position_id, start_km, end_km)
      values (5, 1, '2026-12-07 00:00', null, 11, null, 120, null),
        (6, 1, '2026-12-08 00:00', '2026-12-08 01:00', 12, 12, 125, 125);
  `);
  try {
    const rows = await parkingAnalysisQuery(sql, { carId: 1, now });
    expect(
      rows.some(
        (row) => row.start.toISOString() === "2026-12-07T00:00:00.000Z",
      ),
    ).toBe(false);
  } finally {
    await db.exec("rollback");
  }
});

test("finds a newer unranged observation without anchoring to a future or incomplete position", async () => {
  await db.exec(`begin;
    update positions set ideal_battery_range_km = 250 where id = 9;
    insert into positions (id, car_id, date, latitude, longitude, battery_level, odometer, ideal_battery_range_km)
    values
      (11, 1, '2026-12-06 06:00', 0, 0, null, 120, 250),
      (12, 1, '2026-12-06 07:00', 0, 0, 85, null, 250),
      (13, 1, '2027-01-02 00:00', 0, 0, 85, 120, 250);
  `);
  try {
    const rows = await parkingAnalysisQuery(sql, { carId: 1, now });
    expect(rows[0]).toMatchObject({
      end: new Date("2026-12-06T05:00:00Z"),
      endLevel: 86,
    });
  } finally {
    await db.exec("rollback");
  }
});

test("treats overlapping state records as unknown rather than double-counting", async () => {
  await db.exec(`begin;
    insert into states (id, car_id, state, start_date, end_date)
    values (5, 1, 'offline', '2026-12-01 02:00', '2026-12-01 03:00');
  `);
  try {
    const rows = await parkingAnalysisQuery(sql, { carId: 1, now });
    const session = parkingAnalysis(rows, { now }).latest;
    const affected = rows.find(
      (row) => row.start.toISOString() === "2026-12-01T01:00:00.000Z",
    );
    expect(session).not.toBeNull();
    expect(affected).toMatchObject({ asleepS: 0, offlineS: 0, onlineS: 0 });
    expect(
      parkingAnalysis(affected ? [affected] : [], { now }).latest?.unknownS,
    ).toBe(86_400);
  } finally {
    await db.exec("rollback");
  }
});
