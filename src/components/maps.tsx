"use client";

import { useLanguage, useT } from "@/components/language-provider";

import { LocateFixed, MapPinOff } from "lucide-react";
import { useEffect, useMemo } from "react";
import { useBasemapKey } from "@/components/basemap-key";
import {
  Map as BaseMap,
  type MapProps,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapRoute,
  MarkerContent,
  MarkerTooltip,
  useMap,
  type MapGeoJSONProps,
} from "@/components/ui/map";
import { withBasemapKey } from "@/lib/basemap";
import { chineseMapName, isBasemapName } from "@/lib/map-labels";
import type { MapPlace, TripMarker } from "@/lib/map-points";
import { routeBounds, type LngLat } from "@/lib/route";

const electricBlue = "#3e6ae1";
const labelLayer = "watername_ocean";

const quietMap = {
  cooperativeGestures: true,
  dragRotate: false,
  pitchWithRotate: false,
  touchPitch: false,
  attributionControl: {},
} as const;

function ChineseMapLabels() {
  const { map } = useMap();
  useEffect(() => {
    if (!map) return;
    const apply = () => {
      for (const layer of map.getStyle()?.layers ?? []) {
        if (isBasemapName(layer)) {
          map.setLayoutProperty(layer.id, "text-field", chineseMapName);
        }
      }
    };
    const subscription = map.on("style.load", apply);
    apply();
    return () => subscription.unsubscribe();
  }, [map]);
  return null;
}

function Map({ children, ...props }: MapProps) {
  const language = useLanguage();
  const key = useBasemapKey();
  const t = useT();
  const options = {
    ...quietMap,
    locale: {
      "Map.Title": t("Map"),
      "Marker.Title": t("Map marker"),
      "AttributionControl.ToggleAttribution": t("Toggle attribution"),
      "CooperativeGesturesHandler.WindowsHelpText": t(
        "Use Ctrl + scroll to zoom the map",
      ),
      "CooperativeGesturesHandler.MacHelpText": t(
        "Use ⌘ + scroll to zoom the map",
      ),
      "CooperativeGesturesHandler.MobileHelpText": t(
        "Use two fingers to move the map",
      ),
    },
    transformRequest: (url: string) => ({ url: withBasemapKey(url, key) }),
  };
  return (
    <BaseMap key={language} {...options} {...props}>
      {language === "zh-CN" && <ChineseMapLabels />}
      <MapControls
        position="top-right"
        zoomInLabel={t("Zoom in")}
        zoomOutLabel={t("Zoom out")}
      />
      {children}
    </BaseMap>
  );
}

const carZoom = 15;

function RecenterControl({
  longitude,
  latitude,
}: {
  longitude: number;
  latitude: number;
}) {
  const t = useT();

  const { map } = useMap();
  return (
    <div className="absolute top-2 left-2 z-10 overflow-hidden rounded-md border border-border bg-background shadow-sm">
      <button
        type="button"
        aria-label={t("Center on the car")}
        onClick={() =>
          map?.flyTo({
            center: [longitude, latitude],
            zoom: carZoom,
            duration: 700,
          })
        }
        className="flex size-8 items-center justify-center transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset dark:hover:bg-accent/40"
      >
        <LocateFixed className="size-4" />
      </button>
    </div>
  );
}

function CarDot() {
  return (
    <span className="relative grid size-6 place-items-center">
      <span className="absolute inset-0 animate-ping rounded-full bg-primary/35" />
      <span className="size-3.5 rounded-full border-2 border-white bg-primary" />
    </span>
  );
}

function EndPoint({ kind }: { kind: "start" | "end" }) {
  return kind === "start" ? (
    <span className="block size-3 rounded-full border-2 border-foreground bg-background" />
  ) : (
    <span className="block size-3.5 rounded-full border-2 border-white bg-primary" />
  );
}

type MapTheme = "light" | "dark" | undefined;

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

export function LocationMap({
  longitude,
  latitude,
  theme,
}: {
  longitude: number;
  latitude: number;
  theme?: MapTheme;
}) {
  return (
    <Map center={[longitude, latitude]} zoom={carZoom} theme={theme}>
      <RecenterControl longitude={longitude} latitude={latitude} />
      <MapMarker longitude={longitude} latitude={latitude}>
        <MarkerContent>
          <CarDot />
        </MarkerContent>
      </MapMarker>
    </Map>
  );
}

export function RouteMap({
  route,
  theme,
}: {
  route: LngLat[];
  theme?: MapTheme;
}) {
  const t = useT();

  const bounds = routeBounds(route);
  if (!bounds) {
    return (
      <div className="grid h-full place-items-center text-sm text-subtle">
        {t("TeslaMate stored no positions for this drive.")}
      </div>
    );
  }
  const [start, end] = [route[0], route.at(-1) ?? route[0]];
  return (
    <Map
      bounds={bounds}
      fitBoundsOptions={{ padding: 56, maxZoom: 16 }}
      theme={theme}
    >
      <MapRoute
        coordinates={route}
        color={electricBlue}
        width={4}
        beforeId={labelLayer}
      />
      <MapMarker longitude={start[0]} latitude={start[1]}>
        <MarkerContent>
          <EndPoint kind="start" />
        </MarkerContent>
      </MapMarker>
      <MapMarker longitude={end[0]} latitude={end[1]}>
        <MarkerContent>
          <EndPoint kind="end" />
        </MarkerContent>
      </MapMarker>
    </Map>
  );
}

const placeDotTone: Record<MapPlace["kind"], string> = {
  visit: "border-2 border-white bg-primary",
  charge: "border-2 border-white bg-charge",
  both: "border-[3px] border-charge bg-primary",
};

function PlaceDot({ size, kind }: { size: number; kind: MapPlace["kind"] }) {
  return (
    <span
      className={`block rounded-full ${placeDotTone[kind]}`}
      style={{ width: size, height: size }}
    />
  );
}

export function PlacesMap({
  places,
  theme,
}: {
  places: MapPlace[];
  theme?: MapTheme;
}) {
  const bounds = routeBounds(
    places.map((place): LngLat => [place.longitude, place.latitude]),
  );
  if (!bounds) return null;
  const heaviest = Math.max(1, ...places.map((place) => place.weight));
  return (
    <Map
      bounds={bounds}
      fitBoundsOptions={{ padding: 64, maxZoom: 14 }}
      theme={theme}
    >
      {places.map((place) => (
        <MapMarker
          key={`${place.kind}-${place.key}`}
          longitude={place.longitude}
          latitude={place.latitude}
        >
          <MarkerContent>
            <PlaceDot
              kind={place.kind}
              size={12 + Math.round(20 * Math.sqrt(place.weight / heaviest))}
            />
          </MarkerContent>
          <MarkerTooltip>
            <span className="font-medium">{place.label}</span>
            <span className="opacity-70"> · {place.detail}</span>
          </MarkerTooltip>
        </MapMarker>
      ))}
    </Map>
  );
}

function TripDot({ kind }: { kind: TripMarker["kind"] }) {
  if (kind === "start" || kind === "end") return <EndPoint kind={kind} />;
  if (kind === "charge") return <PlaceDot kind="charge" size={14} />;
  return (
    <span className="block size-3 rounded-full border-2 border-primary bg-background" />
  );
}

export function TripMap({
  routes,
  markers,
  theme,
}: {
  routes: LngLat[][];
  markers: TripMarker[];
  theme?: MapTheme;
}) {
  const t = useT();

  const bounds = routeBounds([
    ...routes.flat(),
    ...markers.map((marker): LngLat => [marker.longitude, marker.latitude]),
  ]);
  if (!bounds) {
    return (
      <div className="grid h-full place-items-center text-sm text-subtle">
        {t("No route to show.")}
      </div>
    );
  }
  return (
    <Map
      bounds={bounds}
      fitBoundsOptions={{ padding: 56, maxZoom: 15 }}
      theme={theme}
    >
      {routes.map((route, index) => (
        <MapRoute
          key={index}
          coordinates={route}
          color={electricBlue}
          width={3}
          interactive={false}
          beforeId={labelLayer}
        />
      ))}
      {markers.map((marker) => (
        <MapMarker
          key={marker.key}
          longitude={marker.longitude}
          latitude={marker.latitude}
        >
          <MarkerContent>
            <TripDot kind={marker.kind} />
          </MarkerContent>
          <MarkerTooltip>
            <span className="font-medium">{marker.label}</span>
            <span className="opacity-70"> · {marker.detail}</span>
          </MarkerTooltip>
        </MapMarker>
      ))}
    </Map>
  );
}

const roadPaint: MapGeoJSONProps["linePaint"] = {
  "line-color": electricBlue,
  "line-width": 2,
  "line-opacity": 0.75,
};

export function DrivenMap({
  roads,
  theme,
}: {
  roads: LngLat[][];
  theme?: MapTheme;
}) {
  const geometry = useMemo(
    (): GeoJSON.MultiLineString => ({
      type: "MultiLineString",
      coordinates: roads,
    }),
    [roads],
  );
  const bounds = routeBounds(roads.flat());
  if (!bounds) return null;
  return (
    <Map
      bounds={bounds}
      fitBoundsOptions={{ padding: 40, maxZoom: 14 }}
      theme={theme}
    >
      <MapGeoJSON data={geometry} fillPaint={false} linePaint={roadPaint} />
    </Map>
  );
}
