import type postgres from "postgres";
import { latestRangedPositionDate } from "./latest-position-sql";
import type { ParkingObservation } from "./parking-analysis";

const dayMs = 86_400_000;
const maximumActivities = 2_000;

export function parkingAnalysisQuery(
  sql: postgres.Sql,
  options: { carId: number; now: Date; lookbackDays?: number },
) {
  const days = Math.min(120, Math.max(90, options.lookbackDays ?? 90));
  const since = new Date(options.now.getTime() - days * dayMs).toISOString();
  const activitySince = new Date(
    options.now.getTime() - (days + 7) * dayMs,
  ).toISOString();
  const until = options.now.toISOString();
  const positionCondition = sql`
    date >= (${since}::timestamptz at time zone 'UTC')
    and date <= (${until}::timestamptz at time zone 'UTC')
    and battery_level between 0 and 100 and odometer is not null
  `;
  return sql<ParkingObservation[]>`
    with selected_drives as (
      select * from drives
      where car_id = ${options.carId}
        and start_date >= (${activitySince}::timestamptz at time zone 'UTC')
        and start_date <= (${until}::timestamptz at time zone 'UTC')
      order by start_date desc, id desc
      limit ${maximumActivities}
    ), selected_charges as (
      select * from charging_processes
      where car_id = ${options.carId}
        and start_date >= (${activitySince}::timestamptz at time zone 'UTC')
        and start_date <= (${until}::timestamptz at time zone 'UTC')
      order by start_date desc, id desc
      limit ${maximumActivities}
    ), latest_position as (
      select * from positions
      where car_id = ${options.carId}
        and ${positionCondition}
        and date >= ${latestRangedPositionDate(sql, options.carId, positionCondition)}
      order by date desc, id desc
      limit 1
    ), activities as (
      select
        1 as kind, d.id, d.start_date,
        case when d.end_date <= (${until}::timestamptz at time zone 'UTC') then d.end_date end as end_date,
        sp.battery_level as start_level, ep.battery_level as end_level,
        coalesce(d.start_km, sp.odometer) as start_km,
        coalesce(d.end_km, ep.odometer) as end_km
      from selected_drives d
      left join positions sp on sp.id = d.start_position_id and sp.car_id = d.car_id
      left join positions ep on ep.id = d.end_position_id and ep.car_id = d.car_id
      union all
      select
        2, c.id, c.start_date,
        case when c.end_date <= (${until}::timestamptz at time zone 'UTC') then c.end_date end,
        c.start_battery_level, c.end_battery_level, p.odometer, p.odometer
      from selected_charges c
      left join positions p on p.id = c.position_id and p.car_id = c.car_id
      union all
      select 3, p.id, p.date, p.date, p.battery_level, p.battery_level,
        p.odometer, p.odometer
      from latest_position p
      where not exists (
        select 1 from selected_drives d
        where d.start_date >= p.date or d.end_date > p.date
      ) and not exists (
        select 1 from selected_charges c
        where c.start_date >= p.date or c.end_date > p.date
      )
    ), ordered as (
      select *,
        lag(end_date) over w as previous_end,
        lag(end_level) over w as previous_level,
        lag(end_km) over w as previous_km,
        max(coalesce(end_date, start_date)) over (
          order by start_date, kind, id rows between unbounded preceding and 1 preceding
        ) as furthest_end
      from activities
      window w as (order by start_date, kind, id)
    ), gaps as (
      select previous_end as start_date, start_date as end_date,
        previous_level as start_level, start_level as end_level,
        extract(epoch from start_date - previous_end) as duration
      from ordered
      where previous_end = furthest_end
        and previous_end >= (${since}::timestamptz at time zone 'UTC')
        and start_date - previous_end >= interval '6 hours'
        and start_date - previous_end <= interval '7 days'
        and previous_level between 0 and 100
        and start_level between 0 and 100
        and previous_km is not null and start_km is not null
        and abs(start_km - previous_km) < 1
    )
    select
      g.start_date at time zone 'UTC' as start,
      g.end_date at time zone 'UTC' as "end",
      g.duration::float8 as "durationS",
      g.start_level::int as "startLevel",
      g.end_level::int as "endLevel",
      coalesce(s.asleep, 0)::float8 as "asleepS",
      coalesce(s.offline, 0)::float8 as "offlineS",
      coalesce(s.online, 0)::float8 as "onlineS",
      (select p.outside_temp::float8 from positions p
        where p.car_id = ${options.carId} and p.outside_temp is not null
          and p.date >= g.start_date - interval '15 minutes'
          and p.date <= g.start_date + interval '15 minutes'
        order by abs(extract(epoch from p.date - g.start_date)), p.id desc
        limit 1) as "outsideC"
    from gaps g
    cross join lateral (
      with intersections as (
        select st.state,
          greatest(st.start_date, g.start_date) as clipped_start,
          least(coalesce(st.end_date, g.end_date), g.end_date) as clipped_end
        from states st
        where st.car_id = ${options.carId}
          and st.start_date >= (${activitySince}::timestamptz at time zone 'UTC')
          and st.start_date < g.end_date
          and (st.end_date is null or st.end_date > g.start_date)
      ), ordered_states as (
        select *, max(clipped_end) over (
          order by clipped_start, clipped_end
          rows between unbounded preceding and 1 preceding
        ) as previous_end
        from intersections
      )
      select
        case when bool_or(previous_end > clipped_start) then null else
          extract(epoch from sum(clipped_end - clipped_start) filter (where state = 'asleep')) end as asleep,
        case when bool_or(previous_end > clipped_start) then null else
          extract(epoch from sum(clipped_end - clipped_start) filter (where state = 'offline')) end as offline,
        case when bool_or(previous_end > clipped_start) then null else
          extract(epoch from sum(clipped_end - clipped_start) filter (where state = 'online')) end as online
      from ordered_states
    ) s
    order by g.end_date desc, g.start_date desc
  `;
}
