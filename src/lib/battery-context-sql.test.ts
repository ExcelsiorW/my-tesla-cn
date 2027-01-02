import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "bun:test";
import type postgres from "postgres";
import { batteryChargingContextQuery } from "./battery-context-sql";
import { demoSchema } from "./demo/schema";
import { createSql } from "./sql-template";

test("charging context separates unknown classification and isolates the car and time window", async () => {
  const db = new PGlite();
  try {
    await db.exec(demoSchema);
    await db.exec(`
      insert into cars (id,eid,vid,vin,settings_id,efficiency,inserted_at,updated_at)
      values (1,1,1,'SYNTHETIC1',1,0.15,now(),now()), (2,2,2,'SYNTHETIC2',2,0.15,now(),now());
      insert into positions (id,car_id,date,latitude,longitude) values
        (1,1,'2026-01-01',10,20),(2,2,'2026-01-01',10,20);
      insert into charging_processes (id,car_id,position_id,start_date,end_date,charge_energy_added) values
        (1,1,1,'2026-01-01','2026-01-01 01:00',20),
        (2,1,1,'2026-01-02','2026-01-02 01:00',30),
        (3,1,1,'2026-01-03','2026-01-03 01:00',10),
        (4,2,2,'2026-01-02','2026-01-02 01:00',100),
        (5,1,1,'2026-02-02','2026-02-02 01:00',100);
      insert into charges (id,charging_process_id,date,charge_energy_added,charger_power,ideal_battery_range_km,fast_charger_present) values
        (1,1,'2026-01-01 00:30',0,11,100,true),(2,2,'2026-01-02 00:30',0,11,100,false),
        (3,4,'2026-01-02 00:30',0,11,100,true),(4,5,'2026-02-02 00:30',0,11,100,true);
    `);
    const sql = createSql(
      async (text, params) => (await db.query(text, params)).rows as never,
    ) as unknown as postgres.Sql;
    expect(
      await batteryChargingContextQuery(
        sql,
        1,
        new Date("2026-01-01"),
        new Date("2026-01-04"),
      ),
    ).toEqual({ dcKwh: 20, knownKwh: 50, unknownKwh: 10 });
  } finally {
    await db.close();
  }
}, 30000);

test("charging context sums numeric energy exactly and matches microsecond window bounds", async () => {
  const db = new PGlite();
  try {
    await db.exec("set timezone = 'UTC'");
    await db.exec(demoSchema);
    await db.exec(`
      insert into cars (id,eid,vid,vin,settings_id,efficiency,inserted_at,updated_at)
      values (1,1,1,'SYNTHETIC1',1,0.15,now(),now());
      insert into positions (id,car_id,date,latitude,longitude) values
        (1,1,'2026-01-01',10,20);
      insert into charging_processes
        (id,car_id,position_id,start_date,end_date,charge_energy_added) values
        (1,1,1,'2025-12-31 23:00','2026-01-01 00:00:00.000000',0.1),
        (2,1,1,'2026-01-01 00:00','2026-01-01 00:10:00.000000',0.2),
        (3,1,1,'2026-01-01 00:20','2026-01-01 01:00:00.000000',0.3),
        (4,1,1,'2025-12-31 22:00','2025-12-31 23:59:59.999999',5),
        (5,1,1,'2026-01-01 00:55','2026-01-01 01:00:00.000001',7),
        (6,1,1,'2026-01-01 00:30','2026-01-01 00:40:00.000000',0.4),
        (7,1,1,'2026-01-01 00:35','2026-01-01 00:45:00.000000',0.5);
      insert into charges
        (id,charging_process_id,date,charge_energy_added,charger_power,ideal_battery_range_km,fast_charger_present) values
        (1,1,'2025-12-31 23:30',0,11,100,true),
        (2,2,'2026-01-01 00:05',0,11,100,true),
        (3,3,'2026-01-01 00:25',0,11,100,true),
        (4,4,'2025-12-31 22:30',0,11,100,true),
        (5,5,'2026-01-01 00:58',0,11,100,true),
        (6,6,'2026-01-01 00:32',0,11,100,null),
        (7,7,'2026-01-01 00:36',0,11,100,false);
    `);
    const sql = createSql(
      async (text, params) => (await db.query(text, params)).rows as never,
    ) as unknown as postgres.Sql;
    const context = await batteryChargingContextQuery(
      sql,
      1,
      new Date("2026-01-01T00:00:00.000Z"),
      new Date("2026-01-01T01:00:00.000Z"),
    );
    expect(context).toEqual({ dcKwh: 0.6, knownKwh: 1.1, unknownKwh: 0.4 });
    expect(Object.is(context.dcKwh, 0.6)).toBe(true);
    expect(Object.is(0.1 + 0.2 + 0.3, 0.6)).toBe(false);
  } finally {
    await db.close();
  }
}, 30000);
