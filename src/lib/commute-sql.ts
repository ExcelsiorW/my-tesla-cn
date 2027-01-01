import type postgres from "postgres";
import type { CommuteDrive } from "./commute";
import { routeDrives } from "./frequent-routes-sql";
import type { RangeKind } from "./range-columns";

export function commuteQuery(
  sql: postgres.Sql,
  options: {
    carId: number;
    anchor: number;
    since: Date;
    now: Date;
    timeZone: string;
    kind: RangeKind;
  },
) {
  return sql<CommuteDrive[]>`
    with ${routeDrives(sql, options)},
    selected as (
      select start_key, end_key from keyed
      where id = ${options.anchor} and start_key <> end_key
    )
    select k.id::int as id, k.start_date at time zone 'UTC' as start,
      k.end_date at time zone 'UTC' as "end",
      case when k.start_key = s.start_key then 'outbound' else 'return' end as direction,
      k.distance::float8 as km, k.duration_min::float8 as minutes,
      case when k.kwh * 1000 / k.distance between 50 and 600 then k.kwh::float8 end as kwh,
      k.outside_temp_avg::float8 as temperature
    from keyed k cross join selected s
    where ((k.start_key = s.start_key and k.end_key = s.end_key)
        or (k.start_key = s.end_key and k.end_key = s.start_key))
      and k.end_date > k.start_date
      and k.end_date <= (${options.now.toISOString()}::timestamptz at time zone 'UTC')
    order by k.end_date,k.id
  `;
}

export function usableLevelQuery(sql: postgres.Sql, carId: number, now: Date) {
  const cutoff = sql`(${now.toISOString()}::timestamptz at time zone 'UTC')`;
  return sql<{ level: number; at: Date }[]>`
    select level, sampled at time zone 'UTC' as at from (
      (select usable_battery_level::int as level, date as sampled from positions
        where car_id=${carId} and usable_battery_level between 0 and 100 and date<=${cutoff}
        order by date desc limit 1)
      union all
      (select c.usable_battery_level::int, c.date from charges c
        join charging_processes p on p.id=c.charging_process_id
        where p.car_id=${carId} and c.usable_battery_level between 0 and 100 and c.date<=${cutoff}
        order by c.date desc limit 1)
    ) recent order by sampled desc limit 1
  `;
}
