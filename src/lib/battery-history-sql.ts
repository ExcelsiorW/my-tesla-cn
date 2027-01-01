import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import type { BatteryHistoryReading } from "./battery-history";
import { lastUsableCharge } from "./last-charge-sql";
import type { RangeKind } from "./range-columns";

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
