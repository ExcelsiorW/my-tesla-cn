import type postgres from "postgres";

export function parkingEvidenceQuery(
  sql: postgres.Sql,
  carId: number,
  at: Date,
) {
  const start = at.toISOString();
  const end = new Date(at.getTime() + 1).toISOString();
  return sql<{ active: boolean; completed: boolean }[]>`
    with ending as (
      select d.start_date as at
      from drives d join positions p on p.id = d.start_position_id and p.car_id = d.car_id
      where d.car_id = ${carId}
        and d.start_date >= (${start}::timestamptz at time zone 'UTC')
        and d.start_date < (${end}::timestamptz at time zone 'UTC')
        and p.battery_level between 0 and 100 and coalesce(d.start_km, p.odometer) is not null
      union all
      select c.start_date
      from charging_processes c join positions p on p.id = c.position_id and p.car_id = c.car_id
      where c.car_id = ${carId}
        and c.start_date >= (${start}::timestamptz at time zone 'UTC')
        and c.start_date < (${end}::timestamptz at time zone 'UTC')
        and c.start_battery_level between 0 and 100 and p.odometer is not null
    )
    select exists (
      select 1 from positions p
      where p.car_id = ${carId}
        and p.date >= (${start}::timestamptz at time zone 'UTC')
        and p.date < (${end}::timestamptz at time zone 'UTC')
        and p.battery_level between 0 and 100 and p.odometer is not null
        and not exists (select 1 from drives d where d.car_id = p.car_id and (d.start_date >= p.date or d.end_date is null or d.end_date > p.date))
        and not exists (select 1 from charging_processes c where c.car_id = p.car_id and (c.start_date >= p.date or c.end_date is null or c.end_date > p.date))
    ) as active,
    exists (
      select 1 from ending e
      where not exists (select 1 from drives d where d.car_id = ${carId} and d.start_date > e.at)
        and not exists (select 1 from charging_processes c where c.car_id = ${carId} and c.start_date > e.at)
    ) as completed
  `;
}
