import type postgres from "postgres";
import { cellKey } from "./frequent-routes-sql";
import type { OtaCharge, OtaDrive, OtaUpdate } from "./ota-comparison";
import type { RangeKind } from "./range-columns";

const maxRecords = 2000;
const cellDegrees = 500 / 111_320;

export async function otaUpdatesQuery(
  sql: postgres.Sql,
  carId: number,
  id: number,
) {
  const updates = await sql<OtaUpdate[]>`
    select id::int, split_part(version, ' ', 1) as version,
      start_date at time zone 'UTC' as "startAt",
      end_date at time zone 'UTC' as "endAt"
    from updates
    where car_id = ${carId}
      and (id = ${id} or id = (
        select id from updates where car_id = ${carId} and start_date < (select start_date from updates where car_id = ${carId} and id = ${id}) order by start_date desc, id desc limit 1
      ) or id = (
        select id from updates where car_id = ${carId} and start_date > (select start_date from updates where car_id = ${carId} and id = ${id}) order by start_date, id limit 1
      ))
    order by start_date, id
  `;
  const index = updates.findIndex((update) => update.id === id);
  return index < 0
    ? null
    : {
        update: updates[index]!,
        previous: updates[index - 1] ?? null,
        next: updates[index + 1] ?? null,
      };
}

export function otaDrivesQuery(
  sql: postgres.Sql,
  options: { carId: number; from: Date; to: Date; kind: RangeKind },
) {
  const startRange = sql(`d.start_${options.kind}_range_km`);
  const endRange = sql(`d.end_${options.kind}_range_km`);
  return sql<OtaDrive[]>`
    with ends as (
      select d.id, d.start_date, d.end_date, d.distance, d.outside_temp_avg,
        (${startRange} - ${endRange}) * car.efficiency as energy,
        d.start_geofence_id, d.end_geofence_id,
        floor(sp.latitude::float8 / ${cellDegrees}::float8) as start_row,
        sp.longitude::float8 as start_lon,
        floor(ep.latitude::float8 / ${cellDegrees}::float8) as end_row,
        ep.longitude::float8 as end_lon
      from drives d
      join cars car on car.id = d.car_id
      left join positions sp on sp.id = d.start_position_id and sp.car_id = d.car_id
      left join positions ep on ep.id = d.end_position_id and ep.car_id = d.car_id
      where d.car_id = ${options.carId}
        and d.start_date >= (${options.from.toISOString()}::timestamptz at time zone 'UTC')
        and d.start_date < (${options.to.toISOString()}::timestamptz at time zone 'UTC')
      order by d.start_date desc, d.id desc
      limit ${maxRecords}
    )
    select e.id::int, e.start_date at time zone 'UTC' as "startAt", e.end_date at time zone 'UTC' as "endAt",
      ${cellKey(sql, "e.start_geofence_id", "e.start_row", "e.start_lon")} as "from",
      ${cellKey(sql, "e.end_geofence_id", "e.end_row", "e.end_lon")} as "to",
      e.outside_temp_avg::float8 as "outsideC", e.distance::float8 as "distanceKm", e.energy::float8 as "energyKwh"
    from ends e
    order by e.start_date, e.id
  `;
}

type ChargeRow = Omit<OtaCharge, "samples"> & {
  samples: { at: string; level: number | null; kwh: number | null }[];
};
export async function otaChargesQuery(
  sql: postgres.Sql,
  options: { carId: number; from: Date; to: Date },
) {
  const rows = await sql<ChargeRow[]>`
    with sessions as (
      select cp.* from charging_processes cp
      where cp.car_id = ${options.carId}
        and cp.start_date >= (${options.from.toISOString()}::timestamptz at time zone 'UTC')
        and cp.start_date < (${options.to.toISOString()}::timestamptz at time zone 'UTC')
        and exists (select 1 from charges c where c.charging_process_id = cp.id and c.fast_charger_present)
      order by cp.start_date desc, cp.id desc
      limit ${maxRecords}
    )
    select cp.id::int, cp.start_date at time zone 'UTC' as "startAt", cp.end_date at time zone 'UTC' as "endAt",
      cp.outside_temp_avg::float8 as "outsideC",
      coalesce(json_agg(json_build_object('at', c.date at time zone 'UTC', 'level', c.battery_level, 'kwh', c.charge_energy_added::float8) order by c.date, c.id) filter (where c.id is not null), '[]'::json) as samples
    from sessions cp
    left join charges c on c.charging_process_id = cp.id and c.date >= cp.start_date and c.date <= cp.end_date
    group by cp.id, cp.start_date, cp.end_date, cp.outside_temp_avg
    order by cp.start_date, cp.id
  `;
  return rows.map((row) => ({
    ...row,
    samples: row.samples.map((sample) => ({
      ...sample,
      at: new Date(sample.at),
    })),
  }));
}
