import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "bun:test";
import type postgres from "postgres";
import { demoSchema } from "./demo/schema";
import { otaUpdatesQuery, otaDrivesQuery, otaChargesQuery } from "./ota-sql";
import { createSql } from "./sql-template";

test("OTA queries isolate a car, clip candidates and read DC endpoint samples", async () => {
  const db = new PGlite();
  try {
    await db.exec(demoSchema);
    await db.exec(`
      insert into cars (id,eid,vid,vin,settings_id,efficiency,inserted_at,updated_at)
      values (1,1,1,'SYNTHETIC1',1,0.15,now(),now()),(2,2,2,'SYNTHETIC2',2,0.15,now(),now());
      insert into updates (id,car_id,start_date,end_date,version) values
        (1,1,'2026-11-01','2026-11-01 01:00','one'),
        (2,1,'2026-12-01','2026-12-01 01:00','two'),
        (3,1,'2026-12-05','2026-12-05 01:00','three'),
        (4,2,'2026-12-02','2026-12-02 01:00','other');
      insert into positions (id,car_id,date,latitude,longitude) values
        (1,1,'2026-11-30',10,20),(2,1,'2026-11-30',11,21);
      insert into drives (id,car_id,start_date,end_date,distance,outside_temp_avg,start_rated_range_km,end_rated_range_km,start_position_id,end_position_id)
        values (1,1,'2026-11-30','2026-11-30 01:00',10,20,100,90,1,2),
               (2,2,'2026-11-30','2026-11-30 01:00',10,20,100,90,1,2);
      insert into charging_processes (id,car_id,position_id,start_date,end_date) values
        (1,1,1,'2026-12-02 01:00','2026-12-02 01:05'),
        (2,2,1,'2026-12-02 01:00','2026-12-02 01:05');
      insert into charges (id,charging_process_id,date,battery_level,charge_energy_added,charger_power,fast_charger_present,ideal_battery_range_km)
        values (1,1,'2026-12-02 01:00',20,0,100,true,100),
               (2,1,'2026-12-02 01:04',30,8,100,true,110),
               (3,2,'2026-12-02 01:00',20,0,100,true,100);
    `);
    const sql = createSql(
      async (text, params) => (await db.query(text, params)).rows as never,
    ) as unknown as postgres.Sql;
    const updates = await otaUpdatesQuery(sql, 1, 2);
    expect(updates?.previous?.id).toBe(1);
    expect(updates?.next?.id).toBe(3);
    expect(await otaUpdatesQuery(sql, 2, 2)).toBeNull();
    const bounds = {
      carId: 1,
      from: new Date("2026-11-25T00:00Z"),
      to: new Date("2026-12-05T00:00Z"),
    };
    const drives = await otaDrivesQuery(sql, { ...bounds, kind: "rated" });
    expect(drives).toHaveLength(1);
    expect(drives[0]?.energyKwh).toBe(1.5);
    expect(drives[0]?.from).not.toBe(drives[0]?.to);
    const charges = await otaChargesQuery(sql, bounds);
    expect(charges).toHaveLength(1);
    expect(charges[0]?.samples.map((s) => s.level)).toEqual([20, 30]);
    expect(charges[0]?.samples[0]?.at).toBeInstanceOf(Date);
  } finally {
    await db.close();
  }
}, 30000);
