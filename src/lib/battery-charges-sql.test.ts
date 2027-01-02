import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type postgres from "postgres";
import { batteryChargesSummaryQuery } from "./battery-charges-sql";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import { demoSchema } from "./demo/schema";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;

type Totals = {
  sessions: number;
  addedKwh: number;
  usedKwh: number;
  acKwh: number;
  dcKwh: number;
};

type Level = { startLevel: number; endLevel: number; endAt: Date };

function legacyTotals(carId: number): Promise<Totals[]> {
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  return sql<Totals[]>`
    with sessions as (
      select
        cp.charge_energy_added as added,
        greatest(cp.charge_energy_added, cp.charge_energy_used) as used,
        coalesce((
          select bool_or(c.fast_charger_present)
          from charges c where c.charging_process_id = cp.id
        ), false) as fast
      from ${sessions} cp
      where cp.car_id = ${carId} and cp.charge_energy_added > 0.01
    )
    select
      count(*)::int as sessions,
      coalesce(sum(added), 0)::float8 as "addedKwh",
      coalesce(sum(used), 0)::float8 as "usedKwh",
      coalesce(sum(added) filter (where not fast), 0)::float8 as "acKwh",
      coalesce(sum(added) filter (where fast), 0)::float8 as "dcKwh"
    from sessions
  `;
}

function legacyLevels(carId: number, from: Date | null): Promise<Level[]> {
  const since = (from ?? new Date(0)).toISOString();
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  return sql<Level[]>`
    select
      start_battery_level::int as "startLevel",
      end_battery_level::int as "endLevel",
      end_date at time zone 'UTC' as "endAt"
    from ${sessions} cp
    where car_id = ${carId}
      and end_date is not null
      and charge_energy_added > 0.01
      and start_battery_level is not null
      and end_battery_level is not null
      and start_date >= (${since}::timestamptz at time zone 'UTC')
  `;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("set timezone = 'UTC'");
  await db.exec(demoSchema);
  await db.exec(`
    insert into cars (id, eid, vid, vin, settings_id, efficiency, inserted_at, updated_at)
    values (1, 1, 1, 'SYNTHETIC1', 1, 0.15, now(), now()),
           (2, 2, 2, 'SYNTHETIC2', 2, 0.15, now(), now());
    insert into positions (id, car_id, date, latitude, longitude) values
      (1, 1, '2026-01-01', 10, 20),
      (2, 2, '2026-01-01', 10, 20);
    insert into charging_processes
      (id, car_id, position_id, start_date, end_date, charge_energy_added,
       charge_energy_used, start_battery_level, end_battery_level) values
      (1, 1, 1, '2026-01-01 10:00', '2026-01-01 11:00', 20, 22, 30, 60),
      (2, 1, 1, '2026-01-02 10:00', '2026-01-02 11:00', 15, null, 50, null),
      (3, 1, 1, '2026-01-03 10:00', null, 10, 8, 55, 70),
      (4, 1, 1, '2026-01-04 10:00', '2026-01-04 11:00', 0.005, 0.01, 40, 50),
      (5, 2, 2, '2026-01-01 10:00', '2026-01-01 11:00', 100, 101, 10, 100),
      (6, 1, 1, '2026-01-05 10:00', '2026-01-05 11:00', 12, 13, 70, 90);
    insert into charges
      (id, charging_process_id, date, charge_energy_added, charger_power,
       ideal_battery_range_km, fast_charger_present) values
      (1, 1, '2026-01-01 10:30', 0, 11, 100, true),
      (2, 2, '2026-01-02 10:30', 0, 11, 100, false),
      (3, 3, '2026-01-03 10:30', 0, 11, 100, true),
      (4, 4, '2026-01-04 10:30', 0, 11, 100, true),
      (5, 5, '2026-01-01 10:30', 0, 11, 100, true),
      (6, 6, '2026-01-05 10:30', 0, 11, 100, false);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

describe("batteryChargesSummaryQuery", () => {
  test("matches the separate totals and levels queries for all time", async () => {
    const summary = await batteryChargesSummaryQuery(sql, 1, null);
    const [totals] = await legacyTotals(1);
    expect(summary.totals).toEqual(totals);
    expect(summary.totals).toEqual({
      sessions: 4,
      addedKwh: 57,
      usedKwh: 60,
      acKwh: 27,
      dcKwh: 30,
    });
    expect(summary.levels).toEqual([...(await legacyLevels(1, null))]);
    expect(summary.levels.map((level) => level.startLevel)).toEqual([
      30, 55, 70,
    ]);
  });

  test("matches the separate queries for a rolling period", async () => {
    const from = new Date("2026-01-04T00:00:00Z");
    const summary = await batteryChargesSummaryQuery(sql, 1, from);
    const [totals] = await legacyTotals(1);
    expect(summary.totals).toEqual(totals);
    expect(summary.levels).toEqual([...(await legacyLevels(1, from))]);
    expect(summary.levels.map((level) => level.startLevel)).toEqual([70]);
  });

  test("keeps cars apart and handles empty histories", async () => {
    const other = await batteryChargesSummaryQuery(sql, 2, null);
    expect(other.totals).toEqual({
      sessions: 1,
      addedKwh: 100,
      usedKwh: 101,
      acKwh: 0,
      dcKwh: 100,
    });
    expect(other.levels.map((level) => level.startLevel)).toEqual([10]);
    expect(await batteryChargesSummaryQuery(sql, 99, null)).toEqual({
      totals: {
        sessions: 0,
        addedKwh: 0,
        usedKwh: 0,
        acKwh: 0,
        dcKwh: 0,
      },
      levels: [],
    });
  });
});
