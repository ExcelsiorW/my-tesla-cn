import type postgres from "postgres";
import type { chargeSessionsRelation } from "./charge-sessions-sql";
import { sinceOf, untilOf } from "./time-bounds";
import type { PlaceParts } from "./vehicle";

type PlaceRow = {
  key: string;
  geofenceId: number | null;
  lastAt: Date;
  latitude: number | null;
  longitude: number | null;
  place: PlaceParts;
};

export type VisitedPlaceRow = PlaceRow & {
  visits: number;
  parkedS: number;
};

export type ChargingPlaceRow = PlaceRow & {
  sessions: number;
  addedKwh: number;
  cost: number | null;
  fast: boolean;
};

type PlaceOptions = {
  carId: number;
  from: Date | null;
  showMap: boolean;
};

export type VisitOptions = PlaceOptions & { to?: Date; limit?: number };

function coordinates(sql: postgres.Sql, showMap: boolean) {
  return showMap
    ? sql`avg(p.latitude)::float8 as latitude, avg(p.longitude)::float8 as longitude`
    : sql`null::float8 as latitude, null::float8 as longitude`;
}

function placeDetails(sql: postgres.Sql) {
  return sql`json_build_object(
    'geofence', g.name, 'name', ad.name, 'road', ad.road,
    'houseNumber', ad.house_number, 'city', ad.city
  ) as place`;
}

export function visitedPlacesQuery(sql: postgres.Sql, options: VisitOptions) {
  const positions = options.showMap
    ? sql`left join positions p on p.id = a.end_position_id`
    : sql``;
  const limit =
    options.limit === undefined ? sql`` : sql`limit ${options.limit}`;
  return sql<VisitedPlaceRow[]>`
    with arrivals as (
      select
        d.id,
        d.end_date,
        lead(d.start_date) over (order by d.start_date, d.id) as next_departure,
        d.end_geofence_id,
        d.end_address_id,
        d.end_position_id
      from drives d
      where d.car_id = ${options.carId}
    ),
    ranked as (
      select
        coalesce('g' || a.end_geofence_id, 'a' || a.end_address_id) as key,
        max(a.end_geofence_id)::int as "geofenceId",
        (array_agg(a.end_address_id order by a.end_date desc, a.id desc))[1] as address_id,
        count(*)::int as visits,
        sum(greatest(0, extract(epoch from (
          coalesce(a.next_departure, now() at time zone 'UTC') - a.end_date
        ))))::float8 as "parkedS",
        max(a.end_date) at time zone 'UTC' as "lastAt",
        ${coordinates(sql, options.showMap)}
      from arrivals a
      ${positions}
      where a.end_date >= (${sinceOf(options.from)}::timestamptz at time zone 'UTC')
        and a.end_date < (${untilOf(options.to ?? null)}::timestamptz at time zone 'UTC')
        and (a.end_geofence_id is not null or a.end_address_id is not null)
      group by 1
      order by visits desc, "parkedS" desc, key
      ${limit}
    )
    select
      r.key, r."geofenceId", r.visits, r."parkedS", r."lastAt",
      r.latitude, r.longitude, ${placeDetails(sql)}
    from ranked r
    left join geofences g on g.id = r."geofenceId"
    left join addresses ad on ad.id = r.address_id
    order by r.visits desc, r."parkedS" desc, r.key
  `;
}

export function chargingPlacesQuery(
  sql: postgres.Sql,
  sessions: ReturnType<typeof chargeSessionsRelation>,
  options: PlaceOptions,
) {
  const positions = options.showMap
    ? sql`left join positions p on p.id = cp.position_id`
    : sql``;
  return sql<ChargingPlaceRow[]>`
    with ranked as (
      select
        coalesce('g' || cp.geofence_id, 'a' || cp.address_id) as key,
        max(cp.geofence_id)::int as "geofenceId",
        (array_agg(cp.address_id order by cp.start_date desc, cp.id desc))[1] as address_id,
        count(*)::int as sessions,
        sum(cp.charge_energy_added)::float8 as "addedKwh",
        sum(cp.cost)::float8 as cost,
        bool_or(coalesce((
          select bool_or(c.fast_charger_present)
          from charges c where c.charging_process_id = cp.id
        ), false)) as fast,
        max(cp.start_date) at time zone 'UTC' as "lastAt",
        ${coordinates(sql, options.showMap)}
      from ${sessions} cp
      ${positions}
      where cp.car_id = ${options.carId}
        and cp.charge_energy_added > 0.01
        and cp.start_date >= (${sinceOf(options.from)}::timestamptz at time zone 'UTC')
        and (cp.geofence_id is not null or cp.address_id is not null)
      group by 1
      order by "addedKwh" desc, key
      limit 8
    )
    select
      r.key, r."geofenceId", r.sessions, r."addedKwh", r.cost, r.fast, r."lastAt",
      r.latitude, r.longitude, ${placeDetails(sql)}
    from ranked r
    left join geofences g on g.id = r."geofenceId"
    left join addresses ad on ad.id = r.address_id
    order by r."addedKwh" desc, r.key
  `;
}
