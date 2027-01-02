import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type postgres from "postgres";
import { capacityHistoryQuery } from "./battery-capacity-sql";
import {
  batteryHistoryBundleQuery,
  batteryHistoryReadingsQuery,
} from "./battery-history-sql";
import { demoSchema } from "./demo/schema";
import { lastUsableCharge } from "./last-charge-sql";
import type { RangeKind } from "./range-columns";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;

type ChargeRow = {
  session: number;
  ratedKm: number;
  preferredKm: number;
  usableLevel: number;
};

const charges = `
  insert into charging_processes (id, car_id, position_id, start_date, end_date)
  values
    (1, 1, 1, '2026-10-20 10:00', '2026-10-20 11:00'),
    (2, 1, 1, '2026-10-21 10:00', '2026-10-21 11:00'),
    (3, 1, 1, '2026-10-22 10:00', '2026-10-22 11:00');
  insert into charges
    (id, charging_process_id, date, charge_energy_added, charger_power,
     usable_battery_level, rated_battery_range_km, ideal_battery_range_km)
  values
    (1, 1, '2026-10-20 10:00', 0, 11, 50, 200, 210),
    (2, 1, '2026-10-20 10:45', 6, 11, 0, 999, 999),
    (3, 1, '2026-10-20 10:30', 4, 11, 60, 240, 250),
    (4, 1, '2026-10-20 10:50', 7, 11, null, 998, 998),
    (5, 2, '2026-10-21 10:00', 0, 11, 0, 300, 310),
    (6, 2, '2026-10-21 10:30', 2, 11, null, 310, 320)
`;

function lastCharges(kind: RangeKind): Promise<ChargeRow[]> {
  return sql<ChargeRow[]>`
    select
      cp.id::int as session,
      c.rated_battery_range_km::float8 as "ratedKm",
      c.preferred_range_km::float8 as "preferredKm",
      c.usable_battery_level::int as "usableLevel"
    from charging_processes cp
    join lateral (${lastUsableCharge(sql, kind)}) c on true
    order by cp.id
  `;
}

function newestCharges(kind: RangeKind): Promise<ChargeRow[]> {
  return sql<ChargeRow[]>`
    select
      cp.id::int as session,
      c.rated_battery_range_km::float8 as "ratedKm",
      c.preferred_range_km::float8 as "preferredKm",
      c.usable_battery_level::int as "usableLevel"
    from charging_processes cp
    join lateral (
      select
        rated_battery_range_km,
        ${sql(`${kind}_battery_range_km`)} as preferred_range_km,
        usable_battery_level
      from charges
      where charging_process_id = cp.id and usable_battery_level > 0
      order by date desc
      limit 1
    ) c on true
    order by cp.id
  `;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("set timezone = 'UTC'");
  await db.exec(demoSchema);
  await db.exec(charges);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

describe("lastUsableCharge", () => {
  test("takes the newest charge with a usable battery level", async () => {
    expect([...(await lastCharges("rated"))]).toEqual([
      { session: 1, ratedKm: 240, preferredKm: 240, usableLevel: 60 },
    ]);
  });

  test("takes the preferred range of the same charge", async () => {
    expect([...(await lastCharges("ideal"))]).toEqual([
      { session: 1, ratedKm: 240, preferredKm: 250, usableLevel: 60 },
    ]);
  });

  test("drops a session without a usable charge, as limit 1 does", async () => {
    for (const kind of ["rated", "ideal"] as const) {
      expect([...(await lastCharges(kind))]).toEqual([
        ...(await newestCharges(kind)),
      ]);
    }
  });
});

describe("capacityHistoryQuery", () => {
  beforeAll(async () => {
    await db.exec(`
      insert into car_settings (id) values (2), (3), (4);
      insert into cars (id, settings_id, eid, vid, vin, inserted_at, updated_at, efficiency)
      values (2,2,2,2,'VIN2',now(),now(),0.14),
             (3,3,3,3,'VIN3',now(),now(),0.145),
             (4,4,4,4,'VIN4',now(),now(),null);
      insert into charging_processes
        (id, car_id, position_id, start_date, end_date, charge_energy_added,
         duration_min, end_battery_level, start_rated_range_km, end_rated_range_km)
      values
        (4,2,1,'2026-10-23 10:00','2026-10-23 12:00',15,120,80,220,320),
        (5,2,1,'2026-10-24 10:00','2026-10-24 12:00',14.99,120,80,220,320),
        (6,2,1,'2026-10-25 10:00','2026-10-25 12:00',30,120,80,120,320),
        (7,2,1,'2026-10-26 10:00','2026-10-26 12:00',20,120,99,320,300),
        (8,2,1,'2026-10-27 10:00',null,30,120,80,120,320),
        (9,3,1,'2026-10-23 10:00','2026-10-23 12:00',14,120,80,320,300);
      insert into charges
        (id, charging_process_id, date, charge_energy_added, charger_power,
         usable_battery_level, rated_battery_range_km, ideal_battery_range_km,
         battery_level, battery_heater_on)
      values
        (7,4,'2026-10-23 09:59',0,11,60,999,999,60,false),
        (8,4,'2026-10-23 11:45',12,11,80,316,320,80,false),
        (9,4,'2026-10-23 11:45',12,11,80,320,336,80,false),
        (10,4,'2026-10-23 11:46',13,11,80,null,999,80,false),
        (11,4,'2026-10-23 11:47',13,11,101,999,999,99,true),
        (12,4,'2026-10-23 12:01',15,11,80,999,999,81,true),
        (13,5,'2026-10-24 12:00',14.99,11,80,300,336,80,false),
        (14,6,'2026-10-25 12:00',30,11,80,308,320,81,false),
        (15,7,'2026-10-26 12:00',20,11,90,360,369,90,true),
        (16,8,'2026-10-27 12:00',30,11,80,310,336,80,false),
        (17,9,'2026-10-23 12:00',14,11,80,300,336,80,false);
    `);
  });

  test("uses only complete, large enough sessions and the same final valid sample", async () => {
    const ideal = await capacityHistoryQuery(sql, 2, "ideal");
    expect(ideal.minimumKwh).toBe(15);
    expect(ideal.usableKwhNew).toBeNull();
    expect(ideal.capacity).toMatchObject([
      {
        at: new Date("2026-10-23T12:00Z"),
        kwh: 60,
        rangeKm: 420,
        usableLevel: 80,
        limited: false,
      },
      { kwh: 57.75, rangeKm: 400, usableLevel: 80, limited: true },
      { kwh: 60, rangeKm: 410, usableLevel: 90, limited: true },
    ]);
    const rated = await capacityHistoryQuery(sql, 2, "rated");
    expect(rated.capacity.map((p) => p.kwh)).toEqual([60, 57.75, 60]);
    expect(rated.capacity[0].rangeKm).toBe(400);
  });

  test("history includes smaller completed sessions when deriving each past rate", async () => {
    const rows = await batteryHistoryReadingsQuery(sql, 2, "rated");
    expect(rows.map((row) => row.id)).toEqual([4, 5, 6, 7]);
    expect(rows.map((row) => row.rate)).toEqual([0.15, 0.15, 0.15, null]);
    expect(rows[0]).toMatchObject({
      ratedRangeKm: 320,
      usableLevel: 80,
      fallbackRate: 0.14,
    });
  });

  test("reports the car threshold even before the first qualifying charge", async () => {
    expect(await capacityHistoryQuery(sql, 3, "rated")).toEqual({
      capacity: [],
      minimumKwh: 14.5,
      usableKwhNew: null,
    });
    for (const id of [4, 99]) {
      expect(await capacityHistoryQuery(sql, id, "rated")).toEqual({
        capacity: [],
        minimumKwh: null,
        usableKwhNew: null,
      });
    }
  });

  test("reads a configured usable capacity only from this car on newer schemas", async () => {
    await db.exec(`
      begin;
      alter table car_settings add column usable_kwh_new numeric;
      update car_settings set usable_kwh_new = 64.8 where id = 2;
    `);
    try {
      expect((await capacityHistoryQuery(sql, 2, "rated")).usableKwhNew).toBe(
        64.8,
      );
      expect(
        (await capacityHistoryQuery(sql, 3, "rated")).usableKwhNew,
      ).toBeNull();
    } finally {
      await db.exec("rollback");
    }
  });

  test("bundle matches the capacity and reading queries field for field", async () => {
    for (const [carId, kind] of [
      [2, "rated"],
      [2, "ideal"],
      [3, "rated"],
      [4, "rated"],
      [99, "rated"],
    ] as const) {
      const capacity = await capacityHistoryQuery(sql, carId, kind);
      const readings = await batteryHistoryReadingsQuery(sql, carId, kind);
      const bundle = await batteryHistoryBundleQuery(sql, carId, kind);
      expect(bundle).toEqual({
        capacity: capacity.capacity,
        minimumKwh: capacity.minimumKwh,
        usableKwhNew: capacity.usableKwhNew,
        readings: [...readings],
      });
    }
  });
});
