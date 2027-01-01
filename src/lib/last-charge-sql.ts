import type postgres from "postgres";
import type { RangeKind } from "./range-columns";

export function lastUsableCharge(sql: postgres.Sql, kind: RangeKind) {
  return sql`
    select
      charges.rated_battery_range_km,
      ${sql(`charges.${kind}_battery_range_km`)} as preferred_range_km,
      charges.usable_battery_level,
      coalesce(charges.battery_level > charges.usable_battery_level, false)
        or coalesce(charges.battery_heater_on, false)
        or coalesce(charges.battery_heater, false) as limited
    from charges
    where charges.charging_process_id = cp.id
      and charges.date between cp.start_date and cp.end_date
      and charges.usable_battery_level between 1 and 100
      and charges.rated_battery_range_km > 0
    order by charges.date desc, charges.id desc
    limit 1
  `;
}
