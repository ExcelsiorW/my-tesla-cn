import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type postgres from "postgres";
import { idlePeriodsQuery } from "./battery-idle-sql";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import { demoSchema } from "./demo/schema";
import type { IdlePeriod } from "./insights";
import type { RangeKind } from "./range-columns";
import { createSql } from "./sql-template";

let db: PGlite;
let sql: postgres.Sql;

function rangeCol(
  client: postgres.Sql,
  kind: RangeKind,
  alias: string,
  position: "start" | "end" | "battery",
) {
  const column =
    position === "battery"
      ? `${kind}_battery_range_km`
      : `${position}_${kind}_range_km`;
  return client(`${alias}.${column}`);
}

function legacyIdlePeriods(
  client: postgres.Sql,
  carId: number,
  from: Date | null,
  kind: RangeKind,
  energyKind: RangeKind,
  minimumHours: number,
) {
  const since = (from ?? new Date(0)).toISOString();
  const sessions = chargeSessionsRelation(client, carId, noPrices);
  return client<IdlePeriod[]>`
    with merged as (
      select
        c.start_date,
        c.end_date,
        ${rangeCol(client, kind, "c", "start")} as start_range,
        ${rangeCol(client, kind, "c", "end")} as end_range,
        ${rangeCol(client, energyKind, "c", "start")} as start_energy_range,
        ${rangeCol(client, energyKind, "c", "end")} as end_energy_range,
        c.start_battery_level as start_level,
        c.end_battery_level as end_level,
        p.usable_battery_level as start_usable,
        p.odometer as start_km,
        p.odometer as end_km
      from ${sessions} c
      join positions p on p.id = c.position_id
      where c.car_id = ${carId}
        and c.start_date >= (${since}::timestamptz at time zone 'UTC')
      union all
      select
        d.start_date,
        d.end_date,
        ${rangeCol(client, kind, "d", "start")},
        ${rangeCol(client, kind, "d", "end")},
        ${rangeCol(client, energyKind, "d", "start")},
        ${rangeCol(client, energyKind, "d", "end")},
        sp.battery_level,
        ep.battery_level,
        sp.usable_battery_level,
        d.start_km,
        d.end_km
      from drives d
      join positions sp on sp.id = d.start_position_id
      join positions ep on ep.id = d.end_position_id
      where d.car_id = ${carId}
        and d.start_date >= (${since}::timestamptz at time zone 'UTC')
    ),
    v as (
      select
        lag(t.end_date) over w as start_date,
        t.start_date as end_date,
        lag(t.end_range) over w as start_range,
        t.start_range as end_range,
        lag(t.end_energy_range) over w as start_energy_range,
        t.start_energy_range as end_energy_range,
        lag(t.end_km) over w as start_km,
        t.start_km as end_km,
        extract(epoch from (t.start_date - lag(t.end_date) over w))
          as duration,
        lag(t.end_level) over w as start_level,
        t.start_level as end_level,
        t.start_level > coalesce(t.start_usable, t.start_level) as reduced
      from merged t
      window w as (order by t.start_date)
    )
    select
      v.start_date at time zone 'UTC' as start,
      v.end_date at time zone 'UTC' as "end",
      v.duration::float8 as "durationS",
      (coalesce(s.sleep, 0) / v.duration)::float8 as standby,
      greatest(v.start_level - v.end_level, 0)::int as "levelLost",
      case when v.reduced then null
        else (v.start_range - v.end_range)::float8 end as "rangeLostKm",
      case when v.reduced then null
        else ((v.start_energy_range - v.end_energy_range) * car.efficiency)::float8
      end as "energyKwh"
    from v
    cross join lateral (
      select extract(epoch from sum(
        least(st.end_date, v.end_date) - greatest(st.start_date, v.start_date)
      )) as sleep
      from states st
      where st.car_id = ${carId}
        and st.state = 'asleep'
        and st.start_date < v.end_date
        and (st.end_date is null or st.end_date > v.start_date)
    ) s
    join cars car on car.id = ${carId}
    where v.duration > ${minimumHours * 3600}
      and v.start_range - v.end_range >= 0
      and v.end_km - v.start_km < 1
    order by v.start_date desc
  `;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec("set timezone = 'UTC'");
  await db.exec(demoSchema);
  await db.exec(`
    insert into cars (id, eid, vid, vin, settings_id, efficiency, inserted_at, updated_at)
    values (1, 1, 1, 'SYNTHETIC1', 1, 0.15, now(), now());
    insert into positions
      (id, car_id, date, latitude, longitude, battery_level,
       usable_battery_level, odometer) values
      (1, 1, '2026-01-01 08:00', 10, 20, 80, 78, 1000),
      (2, 1, '2026-01-01 09:00', 10, 20, 70, 70, 1050),
      (3, 1, '2026-01-01 19:00', 10, 20, 69, 69, 1050),
      (4, 1, '2026-01-01 20:00', 10, 20, 60, 60, 1100),
      (5, 1, '2026-01-03 10:00', 10, 20, 50, 50, 1100),
      (6, 1, '2026-01-03 11:00', 10, 20, 40, 40, 1150),
      (7, 1, '2026-01-05 10:00', 10, 20, 45, 40, 1150),
      (8, 1, '2026-01-05 11:00', 10, 20, 35, 35, 1200),
      (9, 1, '2026-01-06 00:00', 10, 20, 35, 35, 1200);
    insert into drives
      (id, car_id, start_date, end_date, start_position_id, end_position_id,
       start_km, end_km, start_rated_range_km, end_rated_range_km,
       start_ideal_range_km, end_ideal_range_km) values
      (1, 1, '2026-01-01 08:00', '2026-01-01 09:00', 1, 2,
       1000, 1050, 350, 300, 380, 330),
      (2, 1, '2026-01-01 19:00', '2026-01-01 20:00', 3, 4,
       1050, 1100, 290, 250, 320, 280),
      (3, 1, '2026-01-03 10:00', '2026-01-03 11:00', 5, 6,
       1100, 1150, 240, 200, 270, 230),
      (4, 1, '2026-01-05 10:00', '2026-01-05 11:00', 7, 8,
       1150, 1200, 190, 150, 220, 180);
    insert into charging_processes
      (id, car_id, position_id, start_date, end_date, start_battery_level,
       end_battery_level, start_rated_range_km, end_rated_range_km,
       start_ideal_range_km, end_ideal_range_km) values
      (1, 1, 9, '2026-01-06 00:00', '2026-01-06 02:00', 35, 60,
       145, 200, 175, 240);
    insert into states (id, car_id, state, start_date, end_date) values
      (1, 1, 'asleep', '2025-12-20 00:00', '2026-01-02 00:00'),
      (2, 1, 'asleep', '2025-12-01 00:00', '2025-12-10 00:00'),
      (3, 1, 'asleep', '2026-01-03 00:00', null),
      (4, 2, 'asleep', '2026-01-01 00:00', null);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

async function both(
  carId: number,
  from: Date | null,
  kind: RangeKind,
  energyKind: RangeKind,
  minimumHours = 6,
) {
  const next = await idlePeriodsQuery(sql, {
    carId,
    from,
    kind,
    energyKind,
    minimumHours,
  });
  const legacy = await legacyIdlePeriods(
    sql,
    carId,
    from,
    kind,
    energyKind,
    minimumHours,
  );
  expect([...next]).toEqual([...legacy]);
  return [...next];
}

describe("idlePeriodsQuery", () => {
  test("matches the reference query including states that start far before the window", async () => {
    const periods = await both(1, null, "rated", "rated");
    expect(periods.map((period) => period.durationS)).toEqual([
      13 * 3600,
      47 * 3600,
      38 * 3600,
      10 * 3600,
    ]);
    expect(periods[0]).toMatchObject({
      start: new Date("2026-01-05T11:00:00Z"),
      end: new Date("2026-01-06T00:00:00Z"),
      standby: 1,
      levelLost: 0,
      rangeLostKm: 5,
    });
    expect(periods[0].energyKwh).toBeCloseTo(0.75, 12);
    expect(periods[1]).toMatchObject({
      start: new Date("2026-01-03T11:00:00Z"),
      end: new Date("2026-01-05T10:00:00Z"),
      standby: 1,
      levelLost: 0,
      rangeLostKm: null,
      energyKwh: null,
    });
    expect(periods[2].standby).toBeCloseTo(14 / 38, 12);
    expect(periods[2].levelLost).toBe(10);
    expect(periods[2].rangeLostKm).toBe(10);
    expect(periods[2].energyKwh).toBeCloseTo(1.5, 12);
    expect(periods[3].standby).toBe(1);
    expect(periods[3].levelLost).toBe(1);
    expect(periods[3].rangeLostKm).toBe(10);
  });

  test("matches for rated and ideal energy and range selections", async () => {
    await both(1, null, "rated", "ideal");
    await both(1, null, "ideal", "ideal");
    await both(1, null, "ideal", "rated");
  });

  test("applies the start window and minimum duration", async () => {
    const from = new Date("2026-01-02T00:00:00Z");
    const periods = await both(1, from, "rated", "rated");
    expect(periods).toHaveLength(2);
    expect(periods[1].start).toEqual(new Date("2026-01-03T11:00:00Z"));
    expect(await both(1, null, "rated", "rated", 48)).toEqual([]);
    const longOnly = await both(1, null, "rated", "rated", 40);
    expect(longOnly.map((period) => period.durationS)).toEqual([47 * 3600]);
  });

  test("returns nothing without idle gaps", async () => {
    expect(await both(2, null, "rated", "rated")).toEqual([]);
    expect(await both(99, null, "rated", "rated")).toEqual([]);
  });
});
