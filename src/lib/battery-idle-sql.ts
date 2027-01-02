import type postgres from "postgres";
import { noPrices } from "./charge-cost";
import { chargeSessionsRelation } from "./charge-sessions-sql";
import type { IdlePeriod } from "./insights";
import type { RangeKind } from "./range-columns";

function rangeCol(
  sql: postgres.Sql,
  kind: RangeKind,
  alias: string,
  position: "start" | "end" | "battery",
) {
  const column =
    position === "battery"
      ? `${kind}_battery_range_km`
      : `${position}_${kind}_range_km`;
  return sql(`${alias}.${column}`);
}

export function idlePeriodsQuery(
  sql: postgres.Sql,
  options: {
    carId: number;
    from: Date | null;
    kind: RangeKind;
    energyKind: RangeKind;
    minimumHours: number;
  },
) {
  const { carId, kind, energyKind, minimumHours } = options;
  const since = (options.from ?? new Date(0)).toISOString();
  const sessions = chargeSessionsRelation(sql, carId, noPrices);
  return sql<IdlePeriod[]>`
    with merged as (
      select
        c.start_date,
        c.end_date,
        ${rangeCol(sql, kind, "c", "start")} as start_range,
        ${rangeCol(sql, kind, "c", "end")} as end_range,
        ${rangeCol(sql, energyKind, "c", "start")} as start_energy_range,
        ${rangeCol(sql, energyKind, "c", "end")} as end_energy_range,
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
        ${rangeCol(sql, kind, "d", "start")},
        ${rangeCol(sql, kind, "d", "end")},
        ${rangeCol(sql, energyKind, "d", "start")},
        ${rangeCol(sql, energyKind, "d", "end")},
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
    v as materialized (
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
    ),
    filtered_v as materialized (
      select *
      from v
      where v.duration > ${minimumHours * 3600}
        and v.start_range - v.end_range >= 0
        and v.end_km - v.start_km < 1
    ),
    bounds as (
      select min(start_date) as min_start, max(end_date) as max_end
      from filtered_v
    ),
    asleep_states as materialized (
      select st.start_date, st.end_date
      from states st
      cross join bounds b
      where st.car_id = ${carId}
        and st.state = 'asleep'
        and st.start_date < b.max_end
        and (st.end_date is null or st.end_date > b.min_start)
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
    from filtered_v v
    cross join lateral (
      select extract(epoch from sum(
        least(st.end_date, v.end_date) - greatest(st.start_date, v.start_date)
      )) as sleep
      from asleep_states st
      where st.start_date < v.end_date
        and (st.end_date is null or st.end_date > v.start_date)
    ) s
    join cars car on car.id = ${carId}
    order by v.start_date desc
  `;
}
