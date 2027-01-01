import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import { demoSchema } from "./demo/schema";
import { placesFigures, yearPlaceLimit } from "./places-figures";
import { chargingPlacesQuery, visitedPlacesQuery } from "./places-sql";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;

const year = {
  carId: 1,
  from: new Date("2026-01-01T00:00:00Z"),
  to: new Date("2027-01-01T00:00:00Z"),
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(demoSchema);
  await db.exec(`
    set timezone = 'UTC';
    insert into addresses (id, city, inserted_at, updated_at)
      select n, 'City ' || n, now(), now() from generate_series(1, 8) n;
    insert into geofences (id, name, latitude, longitude, inserted_at, updated_at)
      values (1, 'Office', 35, -110, now(), now());
    insert into positions (id, date, latitude, longitude, car_id) values
      (1, now(), 34, -111, 1),
      (2, now(), 36, -109, 1);
    insert into drives
      (id, car_id, start_date, end_date, end_address_id, end_geofence_id, end_position_id)
    values
      (1, 1, '2025-12-31 23:00', '2026-01-01 00:00', 1, 1, 1),
      (2, 1, '2026-01-01 01:00', '2026-01-01 01:30', 2, 1, 2),
      (3, 1, '2026-01-01 02:00', '2026-01-01 02:30', 3, null, null),
      (4, 1, '2026-01-01 03:00', '2026-01-01 03:30', 4, null, null),
      (5, 1, '2026-01-01 04:00', '2026-01-01 04:30', 5, null, null),
      (6, 1, '2026-01-01 05:00', '2026-01-01 05:30', 6, null, null),
      (7, 1, '2026-12-31 22:30', '2026-12-31 23:00', 7, null, null),
      (8, 1, '2026-12-31 23:45', '2027-01-01 00:00', 8, null, null),
      (9, 2, '2026-01-01 01:00', '2026-01-01 02:00', 8, 1, null),
      (10, 3, '2026-02-01 01:00', '2026-02-01 01:30', 3, null, null),
      (11, 3, '2026-02-01 01:00', '2026-02-01 01:40', 4, null, null),
      (12, 3, '2026-02-01 02:00', '2026-02-01 02:20', 3, null, null),
      (13, 3, '2026-02-01 02:40', null, null, null, null);
    insert into charging_processes
      (id, car_id, position_id, start_date, end_date, address_id, geofence_id,
       charge_energy_added, cost)
    values
      (1, 1, 1, '2026-01-01 00:10', '2026-01-01 00:30', 1, 1, 10, 4),
      (2, 1, 2, '2026-01-01 01:35', '2026-01-01 01:55', 2, 1, 15, 3),
      (3, 2, 1, '2026-01-01 02:05', '2026-01-01 02:25', 8, 1, 90, 12);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

function charges(showMap: boolean) {
  const sessions = chargeSessionsRelation(sql, year.carId, noPrices);
  return chargingPlacesQuery(sql, sessions, { ...year, showMap });
}

test("the year keeps its five most visited places and uses the next departure beyond the range", async () => {
  const rows = await visitedPlacesQuery(sql, {
    ...year,
    showMap: false,
    limit: yearPlaceLimit,
  });
  expect(rows.map((row) => row.key)).toEqual(["g1", "a6", "a7", "a3", "a4"]);
  expect(rows[0]).toMatchObject({
    visits: 2,
    parkedS: 5400,
    place: { geofence: "Office", city: "City 2" },
    lastAt: new Date("2026-01-01T01:30:00Z"),
  });
  expect(rows[2].parkedS).toBe(2700);
  const visited = rows.map(({ place, ...row }) => ({
    ...row,
    label: place.city ?? "",
    city: place.city,
  }));
  expect(placesFigures(visited, []).longest?.key).toBe("a6");
  expect(placesFigures(visited.slice(3), []).longest?.key).toBe("a3");
  expect(placesFigures([], []).longest).toBeNull();
});

test("a visible map averages the original positions after grouping by fence", async () => {
  const rows = await visitedPlacesQuery(sql, { ...year, showMap: true });
  expect(rows).toHaveLength(6);
  expect(rows[0]).toMatchObject({ latitude: 35, longitude: -110 });
  expect(rows[1].latitude).toBeNull();
  const charging = await charges(true);
  expect(charging).toHaveLength(1);
  expect(charging[0]).toMatchObject({
    key: "g1",
    sessions: 2,
    addedKwh: 25,
    cost: 7,
    place: { geofence: "Office", city: "City 2" },
    latitude: 35,
    longitude: -110,
  });
});

test("overlapping drives cannot subtract parking and an ongoing drive ends the previous stop", async () => {
  const rows = await visitedPlacesQuery(sql, {
    carId: 3,
    from: null,
    showMap: false,
  });
  expect(
    rows.map(({ key, visits, parkedS }) => [key, visits, parkedS]),
  ).toEqual([
    ["a3", 2, 1200],
    ["a4", 1, 1200],
  ]);
});

test("hidden maps need no position table and preserve the same totals", async () => {
  const visible = await visitedPlacesQuery(sql, { ...year, showMap: true });
  const charging = await charges(true);
  const hide = <T>(row: T) => ({ ...row, latitude: null, longitude: null });
  await db.exec("begin; alter table positions rename to unavailable_positions");
  try {
    const rows = await visitedPlacesQuery(sql, { ...year, showMap: false });
    expect([...rows]).toEqual(visible.map(hide));
    expect([...(await charges(false))]).toEqual(charging.map(hide));
  } finally {
    await db.exec("rollback");
  }
});
