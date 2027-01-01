import "server-only";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";
import { chargeSessions } from "./charge-sessions";
import { database } from "./database";
import { drivenPointsQuery } from "./driven-roads-sql";
import {
  frequentRoutesQuery,
  type FrequentRouteRow,
} from "./frequent-routes-sql";
import { yearPlaceLimit } from "./places-figures";
import {
  chargingPlacesQuery,
  visitedPlacesQuery,
  type ChargingPlaceRow,
  type VisitOptions,
  type VisitedPlaceRow,
} from "./places-sql";
import { drivenPointLimit, drivenRoads, type LngLat } from "./route";
import { placeLabel } from "./vehicle";
import { getEfficiencyRangeKind, getPlaceStyle } from "./viewer";
import { visitedAreas } from "./visited-areas";
import { visitedAreasQuery, visitedPlaceCountQuery } from "./visited-areas-sql";

export type VisitedPlace = Omit<VisitedPlaceRow, "place"> & {
  label: string;
  city: string | null;
};

export type ChargingPlace = Omit<ChargingPlaceRow, "place"> & {
  label: string;
};

export type Geofence = {
  id: number;
  name: string;
  radius: number;
  costPerUnit: number | null;
  sessionFee: number | null;
};

export type FrequentRoute = Omit<FrequentRouteRow, "from" | "to"> & {
  from: string;
  to: string;
};

const shownRoutes = 8;

export async function visitedPlaceCount(
  carId: number,
  from: Date | null,
): Promise<number> {
  await connection();
  const [row] = await visitedPlaceCountQuery(database(), { carId, from });
  return row.places;
}

async function readVisits(options: VisitOptions): Promise<VisitedPlace[]> {
  await connection();
  const [style, rows] = await Promise.all([
    getPlaceStyle(),
    visitedPlacesQuery(database(), options),
  ]);
  return rows.map(({ place, ...row }) => ({
    ...row,
    label: placeLabel(place, style),
    city: place.city,
  }));
}

export const visitedPlaces = cache(
  (carId: number, from: Date | null, showMap: boolean) =>
    readVisits({ carId, from, showMap }),
);

export const yearPlaces = cache((carId: number, from: Date, to: Date) =>
  readVisits({ carId, from, to, limit: yearPlaceLimit, showMap: false }),
);

export const chargingPlaces = cache(
  async (
    carId: number,
    from: Date | null,
    showMap = false,
  ): Promise<ChargingPlace[]> => {
    await connection();
    const [style, { relation: sessions }] = await Promise.all([
      getPlaceStyle(),
      chargeSessions(carId),
    ]);
    const rows = await chargingPlacesQuery(database(), sessions, {
      carId,
      from,
      showMap,
    });
    return rows.map(({ place, ...row }) => ({
      ...row,
      label: placeLabel(place, style),
    }));
  },
);

export const geofenceList = cache(async (): Promise<Geofence[]> => {
  await connection();
  return database()<Geofence[]>`
    select
      id::int as id,
      name,
      radius::int as radius,
      cost_per_unit::float8 as "costPerUnit",
      session_fee::float8 as "sessionFee"
    from geofences
    order by name
  `;
});

export const frequentRoutes = cache(
  async (
    carId: number,
    from: Date | null,
    timeZone: string,
  ): Promise<FrequentRoute[]> => {
    await connection();
    const [style, kind] = await Promise.all([
      getPlaceStyle(),
      getEfficiencyRangeKind(),
    ]);
    const rows = await frequentRoutesQuery(database(), {
      carId,
      since: from ?? new Date(0),
      timeZone,
      kind,
      limit: shownRoutes,
    });
    return rows.map((row) => ({
      ...row,
      from: placeLabel(row.from, style),
      to: placeLabel(row.to, style),
    }));
  },
);

export const areasVisited = cache(async (carId: number, from: Date | null) => {
  await connection();
  const rows = await visitedAreasQuery(database(), {
    carId,
    since: from ?? new Date(0),
  });
  return visitedAreas(rows);
});

async function cachedDrivenRoads(carId: number): Promise<LngLat[][]> {
  "use cache";
  cacheLife("hours");
  const points = await drivenPointsQuery(database(), {
    carId,
    sampleSize: drivenPointLimit,
  });
  return drivenRoads(points);
}

export const drivenRoadMap = cache(
  async (carId: number): Promise<LngLat[][]> => {
    await connection();
    return cachedDrivenRoads(carId);
  },
);
