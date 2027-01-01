import type postgres from "postgres";
import type { ChargePrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import type { ReportWindow } from "./briefing-period";
import type { RangeKind } from "./range-columns";

export type BriefingDay = {
  day: string;
  drives: number;
  km: number;
  minutes: number;
  used: number | null;
  measuredKm: number;
  longest: number | null;
  bestWhPerKm: number | null;
  charges: number;
  added: number;
  cost: number | null;
  priced: number;
  estimated: number;
};

export function briefingQuery(
  sql: postgres.Sql,
  options: {
    carId: number;
    timeZone: string;
    kind: RangeKind;
    prices: ChargePrices;
    window: ReportWindow;
  },
) {
  const { carId, timeZone, kind, prices, window } = options;
  const start = window.start.toISOString();
  const end = window.end.toISOString();
  const cutoff = window.cutoff.toISOString();
  const before = sql(`d.start_${kind}_range_km`);
  const after = sql(`d.end_${kind}_range_km`);
  const charges = chargeSessionsRelation(sql, carId, prices);
  return sql<BriefingDay[]>`
    with journeys as (
      select ((d.start_date at time zone 'UTC') at time zone ${timeZone})::date as day,
        d.distance, d.duration_min,
        case when ${before} is not null and ${after} is not null
          and car.efficiency > 0 and d.distance > 0
          then greatest(${before} - ${after}, 0) * car.efficiency end as used
      from drives d join cars car on car.id = d.car_id
      where d.car_id = ${carId}
        and d.start_date >= (${start}::timestamptz at time zone 'UTC')
        and d.start_date < (${end}::timestamptz at time zone 'UTC')
        and d.end_date <= (${cutoff}::timestamptz at time zone 'UTC')
        and d.end_date >= d.start_date
    ), daily as (
      select day, count(*) as drives, sum(distance) as km,
        sum(duration_min) as minutes, sum(used) as used,
        sum(distance) filter (where used is not null) as measured,
        max(distance) as longest,
        min(1000 * used / nullif(distance,0)) filter (
          where distance >= 5 and 1000 * used / nullif(distance,0) between 50 and 600
        ) as best
      from journeys group by day
    ), charging as (
      select ((cp.start_date at time zone 'UTC') at time zone ${timeZone})::date as day,
        count(*) as sessions, sum(cp.charge_energy_added) as added,
        sum(cp.cost) as cost, count(cp.cost) as priced,
        count(*) filter (where cp.cost_estimated) as estimated
      from ${charges} cp
      where cp.start_date >= (${start}::timestamptz at time zone 'UTC')
        and cp.start_date < (${end}::timestamptz at time zone 'UTC')
        and cp.end_date <= (${cutoff}::timestamptz at time zone 'UTC')
        and cp.end_date >= cp.start_date and cp.charge_energy_added > 0.01
      group by 1
    )
    select to_char(day, 'YYYY-MM-DD') as day,
      coalesce(drives, 0)::int as drives, coalesce(km, 0)::float8 as km,
      coalesce(minutes, 0)::int as minutes, used::float8 as used,
      coalesce(measured, 0)::float8 as "measuredKm", longest::float8 as longest,
      best::float8 as "bestWhPerKm",
      coalesce(sessions, 0)::int as charges, coalesce(added, 0)::float8 as added,
      cost::float8 as cost, coalesce(priced, 0)::int as priced,
      coalesce(estimated, 0)::int as estimated
    from daily full join charging using (day)
    order by day
  `;
}
