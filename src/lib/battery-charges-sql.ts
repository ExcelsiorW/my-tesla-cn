import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";

export type BatteryChargeTotals = {
  sessions: number;
  addedKwh: number;
  usedKwh: number;
  acKwh: number;
  dcKwh: number;
};

type BatteryChargeLevel = {
  startLevel: number;
  endLevel: number;
  endAt: Date;
};

export type BatteryChargesSummary = {
  totals: BatteryChargeTotals;
  levels: BatteryChargeLevel[];
};

type SummaryRow = BatteryChargeTotals & {
  startLevel: number | null;
  endLevel: number | null;
  endAt: Date | null;
};

export async function batteryChargesSummaryQuery(
  sql: postgres.Sql,
  carId: number,
  from: Date | null,
): Promise<BatteryChargesSummary> {
  const since = (from ?? new Date(0)).toISOString();
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  const rows = await sql<SummaryRow[]>`
    with sessions as materialized (
      select
        cp.car_id,
        cp.charge_energy_added,
        cp.charge_energy_used,
        cp.start_date,
        cp.end_date,
        cp.start_battery_level,
        cp.end_battery_level,
        coalesce((
          select bool_or(c.fast_charger_present)
          from charges c where c.charging_process_id = cp.id
        ), false) as fast
      from ${sessions} cp
      where cp.car_id = ${carId} and cp.charge_energy_added > 0.01
    ),
    totals as (
      select
        count(*)::int as sessions,
        coalesce(sum(charge_energy_added), 0)::float8 as "addedKwh",
        coalesce(
          sum(greatest(charge_energy_added, charge_energy_used)), 0
        )::float8 as "usedKwh",
        coalesce(
          sum(charge_energy_added) filter (where not fast), 0
        )::float8 as "acKwh",
        coalesce(
          sum(charge_energy_added) filter (where fast), 0
        )::float8 as "dcKwh"
      from sessions
    )
    select
      t.sessions,
      t."addedKwh",
      t."usedKwh",
      t."acKwh",
      t."dcKwh",
      l."startLevel",
      l."endLevel",
      l."endAt"
    from totals t
    left join lateral (
      select
        cp.start_battery_level::int as "startLevel",
        cp.end_battery_level::int as "endLevel",
        cp.end_date at time zone 'UTC' as "endAt"
      from sessions cp
      where cp.car_id = ${carId}
        and cp.end_date is not null
        and cp.charge_energy_added > 0.01
        and cp.start_battery_level is not null
        and cp.end_battery_level is not null
        and cp.start_date >= (${since}::timestamptz at time zone 'UTC')
    ) l on true
  `;
  const first = rows[0];
  return {
    totals: {
      sessions: first?.sessions ?? 0,
      addedKwh: first?.addedKwh ?? 0,
      usedKwh: first?.usedKwh ?? 0,
      acKwh: first?.acKwh ?? 0,
      dcKwh: first?.dcKwh ?? 0,
    },
    levels: rows.flatMap((row) =>
      row.endAt === null || row.startLevel === null || row.endLevel === null
        ? []
        : [
            {
              startLevel: row.startLevel,
              endLevel: row.endLevel,
              endAt: row.endAt,
            },
          ],
    ),
  };
}
