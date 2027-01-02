"use client";

import { useT } from "@/components/language-provider";

import { MapPinOff } from "lucide-react";
import dynamic from "next/dynamic";
import type {
  DrivenMapProps,
  LocationMapProps,
  PlacesMapProps,
  RouteMapProps,
  TripMapProps,
} from "@/components/maps-canvas";

function MapPlaceholder() {
  return <div className="h-full w-full bg-muted/40" />;
}

export const LocationMap = dynamic<LocationMapProps>(
  () => import("@/components/maps-canvas").then((module) => module.LocationMap),
  { ssr: false, loading: MapPlaceholder },
);

export const RouteMap = dynamic<RouteMapProps>(
  () => import("@/components/maps-canvas").then((module) => module.RouteMap),
  { ssr: false, loading: MapPlaceholder },
);

export const PlacesMap = dynamic<PlacesMapProps>(
  () => import("@/components/maps-canvas").then((module) => module.PlacesMap),
  { ssr: false, loading: MapPlaceholder },
);

export const TripMap = dynamic<TripMapProps>(
  () => import("@/components/maps-canvas").then((module) => module.TripMap),
  { ssr: false, loading: MapPlaceholder },
);

export const DrivenMap = dynamic<DrivenMapProps>(
  () => import("@/components/maps-canvas").then((module) => module.DrivenMap),
  { ssr: false, loading: MapPlaceholder },
);

export function MapsOff() {
  const t = useT();

  return (
    <div className="grid h-full place-items-center bg-muted/40 text-sm text-subtle">
      <span className="flex items-center gap-2">
        <MapPinOff className="size-4" />
        {t("Maps are off in Settings.")}
      </span>
    </div>
  );
}
