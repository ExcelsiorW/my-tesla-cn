import type postgres from "postgres";
import type { BatteryCapacityPoint } from "./battery-capacity-sql";
import type { BatteryHistoryReading } from "./battery-history";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import { lastUsableCharge } from "./last-charge-sql";
import type { RangeKind } from "./range-columns";

export type BatteryHistoryBundle = {
  capacity: BatteryCapacityPoint[];
  minimumKwh: number | null;
  usableKwhNew: number | null;
  readings: BatteryHistoryReading[];
};

type BundleRow = {
  minimumKwh: number | null;
  usableKwhNew: number | null;
  qualifying: boolean | null;
  at: Date | null;
  id: number | null;
  addedKwh: number | null;
  outsideC: number | null;
  odometerKm: number | null;
  rate: number | null;
  fallbackRate: number | null;
  ratedRangeKm: number | null;
  rangeKm: number | null;
  usableLevel: number | null;
  limited: boolean | null;
  kwh: number | null;
  capacityRangeKm: number | null;
};

export function batteryHistoryReadingsQuery(
  sql: postgres.Sql,
  carId: number,
  kind: RangeKind,
) {
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  return sql<BatteryHistoryReading[]>`
    select cp.end_date at time zone 'UTC' as at, cp.id::int as id,
      cp.charge_energy_added::float8 as "addedKwh", cp.outside_temp_avg::float8 as "outsideC",
      p.odometer::float8 as "odometerKm",
      case when cp.duration_min > 10 and cp.end_battery_level <= 95
        and cp.end_rated_range_km > cp.start_rated_range_km
        then round(cp.charge_energy_added / nullif(cp.end_rated_range_km - cp.start_rated_range_km, 0), 3)::float8
      end as rate,
      case when car.efficiency > 0 then car.efficiency::float8 end as "fallbackRate",
      c.rated_battery_range_km::float8 as "ratedRangeKm",
      c.preferred_range_km::float8 as "rangeKm", c.usable_battery_level::int as "usableLevel", c.limited
    from ${sessions} cp
    join cars car on car.id = cp.car_id
    left join lateral (${lastUsableCharge(sql, kind)}) c on true
    left join positions p on p.id = cp.position_id
    where cp.end_date is not null and cp.end_date <= (now() at time zone 'UTC') and cp.charge_energy_added > 0
    order by cp.end_date, cp.id
  `;
}

export async function batteryHistoryBundleQuery(
  sql: postgres.Sql,
  carId: number,
  kind: RangeKind,
): Promise<BatteryHistoryBundle> {
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  const rows = await sql<BundleRow[]>`
    with completed as materialized (
      select id, car_id, position_id, start_date, end_date, charge_energy_added,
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
      (to_jsonb(cs) ->> 'usable_kwh_new')::float8 as new_kwh,
      car.efficiency as efficiency
      from cars car
      left join car_settings cs on cs.id = car.settings_id
      where car.id = ${carId}
    )
    select
      (v.kwh_per_km * 100)::float8 as "minimumKwh",
      v.new_kwh as "usableKwhNew",
      (
        v.kwh_per_km is not null
        and cp.charge_energy_added >= v.kwh_per_km * 100
        and c.rated_battery_range_km is not null
      ) as qualifying,
      cp.end_date at time zone 'UTC' as at,
      cp.id::int as id,
      cp.charge_energy_added::float8 as "addedKwh",
      cp.outside_temp_avg::float8 as "outsideC",
      p.odometer::float8 as "odometerKm",
      case when cp.duration_min > 10 and cp.end_battery_level <= 95
        and cp.end_rated_range_km > cp.start_rated_range_km
        then round(cp.charge_energy_added /
          nullif(cp.end_rated_range_km - cp.start_rated_range_km, 0), 3)::float8
      end as rate,
      case when v.efficiency > 0 then v.efficiency::float8 end as "fallbackRate",
      c.rated_battery_range_km::float8 as "ratedRangeKm",
      c.preferred_range_km::float8 as "rangeKm",
      c.usable_battery_level::int as "usableLevel",
      c.limited,
      (c.rated_battery_range_km * v.kwh_per_km * 100
        / c.usable_battery_level)::float8 as kwh,
      (c.preferred_range_km * 100.0
        / c.usable_battery_level)::float8 as "capacityRangeKm"
    from vehicle v
    left join lateral (
      select * from completed
      order by end_date, id
    ) cp on true
    left join lateral (${lastUsableCharge(sql, kind)}) c on true
    left join positions p on p.id = cp.position_id
    order by cp.end_date, cp.id
  `;
  const capacity: (BatteryCapacityPoint & {
    minimumKwh: number | null;
    usableKwhNew: number | null;
  })[] = [];
  const readings: BatteryHistoryReading[] = [];
  for (const row of rows) {
    if (row.at === null || row.id === null || row.addedKwh === null) continue;
    readings.push({
      at: row.at,
      id: row.id,
      addedKwh: row.addedKwh,
      outsideC: row.outsideC,
      odometerKm: row.odometerKm,
      rate: row.rate,
      fallbackRate: row.fallbackRate,
      ratedRangeKm: row.ratedRangeKm,
      rangeKm: row.rangeKm,
      usableLevel: row.usableLevel,
      limited: row.limited,
    });
    if (
      row.qualifying === true &&
      row.kwh !== null &&
      row.capacityRangeKm !== null &&
      row.usableLevel !== null &&
      row.limited !== null
    ) {
      capacity.push({
        minimumKwh: row.minimumKwh,
        usableKwhNew: row.usableKwhNew,
        at: row.at,
        chargeId: row.id,
        addedKwh: row.addedKwh,
        outsideC: row.outsideC,
        kwh: row.kwh,
        rangeKm: row.capacityRangeKm,
        usableLevel: row.usableLevel,
        limited: row.limited,
        odometerKm: row.odometerKm,
      });
    }
  }
  return {
    capacity,
    minimumKwh: rows[0]?.minimumKwh ?? null,
    usableKwhNew: rows[0]?.usableKwhNew ?? null,
    readings,
  };
}
