import type { FrequentRouteRow } from "./frequent-routes-sql";
import type { ChargingPlaceRow, VisitedPlaceRow } from "./places-sql";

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
