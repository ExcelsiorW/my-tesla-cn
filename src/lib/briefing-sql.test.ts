import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "bun:test";
import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { demoSchema } from "./demo/schema";
import { createSql } from "./sql-template";
import { briefingPeriod } from "./briefing-period";
import { briefingQuery } from "./briefing-sql";

test("daily summaries use local starts, completed rows, matched energy coverage and charge price provenance", async () => {
  const db = new PGlite();
  try {
    await db.exec(demoSchema);
    await db.exec(`
    insert into cars (id, eid, vid, inserted_at, updated_at, vin, settings_id, efficiency)
      values (1, 1, 1, now(), now(), 'TEST', 1, 0.15);
    insert into drives (id, car_id, start_date,end_date,distance,duration_min,start_rated_range_km,end_rated_range_km)
      values (1,1,'2026-12-31 16:00','2026-12-31 16:30',20,30,300,280),
        (2,1,'2027-01-01 15:50','2027-01-01 16:10',10,20,null,null),
        (3,1,'2027-01-01 16:00','2027-01-01 16:20',7,20,120,110),
        (4,1,'2027-01-01 14:00',null,40,50,230,200);
    insert into charging_processes (id, car_id, position_id,start_date,end_date,charge_energy_added,charge_energy_used,cost)
      values (1,1,1,'2027-01-01 02:00','2027-01-01 03:00',10,12,0),
        (2,1,1,'2027-01-01 04:00','2027-01-01 05:00',15,16,null),
        (3,1,1,'2027-01-01 07:00',null,7,8,null),
        (4,2,1,'2027-01-01 06:00','2027-01-01 06:20',100,112,150);
  `);
    const sql = createSql(
      async (text, params) => (await db.query(text, params)).rows as never,
    ) as unknown as postgres.Sql;
    const timeZone = "Asia/Shanghai";
    const dates = briefingPeriod(
      new Date("2027-01-04T00:00Z"),
      timeZone,
      "monday",
      "day",
      "2027-01-01",
    );
    const options = {
      carId: 1,
      timeZone,
      window: dates.current,
      kind: "rated" as const,
      prices: noPrices,
    };
    expect([...(await briefingQuery(sql, options))]).toEqual([
      {
        day: "2027-01-01",
        drives: 2,
        km: 30,
        minutes: 50,
        used: 3,
        measuredKm: 20,
        longest: 20,
        bestWhPerKm: 150,
        charges: 2,
        added: 25,
        cost: 0,
        priced: 1,
        estimated: 0,
      },
    ]);
    const [priced] = await briefingQuery(sql, {
      ...options,
      prices: { ...noPrices, perKwh: 0.5 },
    });
    expect(priced).toMatchObject({ priced: 2, cost: 8, estimated: 1 });
    const [partial] = await briefingQuery(sql, {
      ...options,
      window: { ...options.window, cutoff: new Date("2027-01-01T04:30:00Z") },
    });
    expect(partial).toMatchObject({ drives: 1, charges: 1, km: 20 });
  } finally {
    await db.close();
  }
}, 30000);
