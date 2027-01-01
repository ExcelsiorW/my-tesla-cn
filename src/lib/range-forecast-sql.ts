import type postgres from "postgres";
import type { ForecastDrive } from "./range-forecast";
import type { RangeKind } from "./range-columns";

const dayMs = 86_400_000;
const maximumDrives = 2_000;

export function rangeForecastQuery(
  sql: postgres.Sql,
  options: { carId: number; now: Date; kind: RangeKind },
) {
  const since = new Date(options.now.getTime() - 90 * dayMs).toISOString();
  const until = options.now.toISOString();
  const kind = options.kind === "ideal" ? "ideal" : "rated";
  const startRange = sql(`d.start_${kind}_range_km`);
  const endRange = sql(`d.end_${kind}_range_km`);
  return sql<ForecastDrive[]>`
    with candidates as (
      select * from drives
      where car_id = ${options.carId}
        and start_date >= (${since}::timestamptz at time zone 'UTC')
        and end_date <= (${until}::timestamptz at time zone 'UTC')
        and end_date > start_date
        and distance >= 5
      order by start_date desc, id desc
      limit ${maximumDrives}
    )
    select
      d.end_date at time zone 'UTC' as "endAt",
      d.distance::float8 as "distanceKm",
      (extract(epoch from d.end_date - d.start_date) / 60)::float8 as "durationMin",
      ((${startRange} - ${endRange}) * car.efficiency)::float8 as "energyKwh",
      d.outside_temp_avg::float8 as "outsideTempC"
    from candidates d
    join cars car on car.id = d.car_id and car.efficiency > 0
    left join positions sp on sp.id = d.start_position_id and sp.car_id = d.car_id
    left join positions ep on ep.id = d.end_position_id and ep.car_id = d.car_id
    where ${startRange} > ${endRange}
      and not coalesce(sp.battery_level > sp.usable_battery_level, false)
      and not coalesce(ep.battery_level > ep.usable_battery_level, false)
    order by d.start_date desc, d.id desc
  `;
}
