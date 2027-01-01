import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";

export type BatteryChargingContext = {
  dcKwh: number;
  knownKwh: number;
  unknownKwh: number;
};

export async function batteryChargingContextQuery(
  sql: postgres.Sql,
  carId: number,
  from: Date,
  to: Date,
): Promise<BatteryChargingContext> {
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  const [row] = await sql<BatteryChargingContext[]>`
    with classified as (
      select cp.charge_energy_added as energy,
        (select case when bool_or(c.fast_charger_present is true) then true
          when bool_and(c.fast_charger_present is false) then false end from charges c
          where c.charging_process_id = cp.id and c.date between cp.start_date and cp.end_date) as fast
      from ${sessions} cp
      where cp.end_date >= (${from.toISOString()}::timestamptz at time zone 'UTC')
        and cp.end_date <= (${to.toISOString()}::timestamptz at time zone 'UTC')
        and cp.charge_energy_added > 0
    )
    select
      coalesce(sum(energy) filter (where fast), 0)::float8 as "dcKwh",
      coalesce(sum(energy) filter (where fast is not null), 0)::float8 as "knownKwh",
      coalesce(sum(energy) filter (where fast is null), 0)::float8 as "unknownKwh"
    from classified
  `;
  return row ?? { dcKwh: 0, knownKwh: 0, unknownKwh: 0 };
}
