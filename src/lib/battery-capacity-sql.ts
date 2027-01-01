import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import type { CapacityPoint } from "./insights";
import { lastUsableCharge } from "./last-charge-sql";
import type { RangeKind } from "./range-columns";

export type BatteryCapacityPoint = CapacityPoint & {
  rangeKm: number;
  odometerKm: number | null;
  chargeId?: number;
  addedKwh?: number;
  outsideC?: number | null;
};

type CapacitySettings = {
  minimumKwh: number | null;
  usableKwhNew: number | null;
};

type CapacityRow = CapacitySettings & (BatteryCapacityPoint | { at: null });

export async function capacityHistoryQuery(
  sql: postgres.Sql,
  carId: number,
  kind: RangeKind,
) {
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  const rows = await sql<CapacityRow[]>`
    with completed as materialized (
      select id, position_id, start_date, end_date, charge_energy_added,
        duration_min, end_battery_level, start_rated_range_km, end_rated_range_km,
        outside_temp_avg
      from ${sessions} s
      where end_date is not null and end_date <= (now() at time zone 'UTC')
        and charge_energy_added > 0
    ), rates as (
      select round(charge_energy_added /
          nullif(end_rated_range_km - start_rated_range_km, 0), 3) as rate
      from completed
      where duration_min > 10 and end_battery_level <= 95
        and end_rated_range_km > start_rated_range_km
    ), vehicle as (
      select coalesce(
        (select mode() within group (order by rate) from rates where rate > 0),
        case when car.efficiency > 0 then car.efficiency::numeric end
      ) as kwh_per_km,
      (to_jsonb(cs) ->> 'usable_kwh_new')::float8 as new_kwh
      from cars car
      left join car_settings cs on cs.id = car.settings_id
      where car.id = ${carId}
    )
    select
      (v.kwh_per_km * 100)::float8 as "minimumKwh",
      v.new_kwh as "usableKwhNew",
      r.end_date at time zone 'UTC' as at,
      r.id::int as "chargeId",
      r.charge_energy_added::float8 as "addedKwh",
      r.outside_temp_avg::float8 as "outsideC",
      (r.rated_battery_range_km * v.kwh_per_km * 100
        / r.usable_battery_level)::float8 as kwh,
      (r.preferred_range_km * 100.0
        / r.usable_battery_level)::float8 as "rangeKm",
      r.usable_battery_level::int as "usableLevel",
      r.limited,
      p.odometer::float8 as "odometerKm"
    from vehicle v
    left join lateral (
      select cp.id, cp.position_id, cp.end_date, cp.charge_energy_added,
        cp.outside_temp_avg, c.*
      from completed cp
      join lateral (${lastUsableCharge(sql, kind)}) c on true
      where cp.charge_energy_added >= v.kwh_per_km * 100
    ) r on true
    left join positions p on p.id = r.position_id
    order by r.end_date, r.id
  `;
  const capacity: BatteryCapacityPoint[] = [];
  for (const row of rows) {
    if (row.at !== null) capacity.push(row);
  }
  return {
    capacity,
    minimumKwh: rows[0]?.minimumKwh ?? null,
    usableKwhNew: rows[0]?.usableKwhNew ?? null,
  };
}
