import type { Formatter } from "../format";
import type { PeriodId } from "../insights";
import { placesOnMap } from "../map-points";
import type {
  ChargingPlace,
  FrequentRoute,
  Geofence,
  VisitedPlace,
} from "../places-data";
import { placesFigures } from "../places-figures";
import type { LngLat } from "../route";
import { toElevation, type UnitSystem } from "../units";
import type { VisitedArea } from "../visited-areas";
import type { AppPanel, AppRecord, InsightPage } from "./contract";
import { panel, periodChoices, periodLabel } from "./panels";
import { appStat, statsWithValue } from "./values";

export type PlacesInput = {
  visited: VisitedPlace[];
  charging: ChargingPlace[];
  geofences: Geofence[];
  routes: FrequentRoute[];
  areas: {
    countries: VisitedArea[];
    states: VisitedArea[];
    cities: VisitedArea[];
  };
  roads: LngLat[][];
};

const shownAreas = 10;

function plural(
  count: number,
  one: string,
  many: string,
  f?: Formatter,
): string {
  const word = count === 1 ? one : many;
  return `${count} ${f ? f.t(word) : word}`;
}

export function placesSummary(
  visitedCount: number,
  period: PeriodId,
  f?: Formatter,
): string {
  const count = visitedCount
    ? plural(visitedCount, "place", "places", f)
    : f
      ? f.t("No place")
      : "No place";
  return f
    ? f.t("{0}, {1}", count, periodLabel(period, f).toLowerCase())
    : `${count}, ${periodLabel(period).toLowerCase()}`;
}

export function record(
  input: Pick<AppRecord, "key" | "title"> & Partial<AppRecord>,
): AppRecord {
  return {
    rank: null,
    badge: null,
    value: null,
    detail: null,
    note: null,
    bar: null,
    target: null,
    links: [],
    ...input,
  };
}

export function visitedRecords(
  places: VisitedPlace[],
  figures: Pick<
    ReturnType<typeof placesFigures>,
    "mostVisits" | "chargingKeys"
  >,
  f: Formatter,
  now: Date,
): AppRecord[] {
  return places.map((place, index) =>
    record({
      key: place.key,
      rank: index + 1,
      title: place.label,
      value: plural(place.visits, "visit", "visits", f),
      detail: [
        place.city && place.city !== place.label ? place.city : null,
        f.t("{0} parked", f.span(place.parkedS / 60)),
        f.t("last visit {0}", f.dayInline(place.lastAt, now)),
      ]
        .filter(Boolean)
        .join(" · "),
      bar: {
        share: place.visits / figures.mostVisits,
        color: figures.chargingKeys.has(place.key) ? "charge" : "primary",
      },
    }),
  );
}

function areaStat(label: string, areas: VisitedArea[]) {
  return appStat(label, String(areas.length), {
    detail: areas.length === 1 ? areas[0]!.name : null,
  });
}

function areaPanel(
  title: string,
  areas: VisitedArea[],
  f: Formatter,
): AppPanel | null {
  if (areas.length < 2) return null;
  const shown = areas.slice(0, shownAreas);
  const most = Math.max(1, ...shown.map((area) => area.places));
  return panel(
    title,
    [
      {
        kind: "records",
        rows: shown.map((area, index) =>
          record({
            key: area.key,
            rank: index + 1,
            title: area.name,
            value: plural(area.places, "place", "places", f),
            detail: area.within,
            bar: { share: area.places / most, color: "primary" },
          }),
        ),
      },
    ],
    null,
    f.t,
  );
}

export function placesPage(
  input: PlacesInput,
  settings: UnitSystem,
  period: PeriodId,
  f: Formatter,
  now: Date,
  showMaps: boolean,
): InsightPage {
  const { visited, charging, geofences, routes } = input;
  const mapPlaces = showMaps ? placesOnMap(visited, charging, f.t) : [];
  const figures = placesFigures(visited, charging);
  const { longest, parkedTotal } = figures;
  const mostTime =
    longest && parkedTotal
      ? `${Math.round((longest.parkedS / parkedTotal) * 100)}%`
      : null;
  return {
    title: f.t("Places"),
    subtitle: periodLabel(period, f),
    period,
    periods: periodChoices(f),
    hero: statsWithValue([
      appStat(f.t("Places"), String(visited.length), {
        detail: f.t("{0} arrivals", figures.arrivals),
      }),
      appStat(f.t("Most time"), mostTime ?? "—", {
        detail: mostTime && longest ? f.t("at {0}", longest.label) : null,
      }),
      appStat(f.t("Charging places"), String(charging.length), {
        detail: f.t("{0} kWh added", f.number(figures.chargedTotal)),
      }),
      appStat(f.t("Saved places"), String(geofences.length), {
        detail: f.t("Geofences in TeslaMate"),
      }),
    ]),
    heroBlocks: [],
    sections: [
      {
        title: null,
        subtitle: null,
        period: false,
        panels: [
          panel(
            f.t("Map"),
            [
              !showMaps
                ? { kind: "note", text: f.t("Maps are off in Settings.") }
                : mapPlaces.length > 0 && { kind: "map", places: mapPlaces },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Most visited"),
            [
              figures.top.length > 0 && {
                kind: "records",
                rows: visitedRecords(figures.top, figures, f, now),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Charging places"),
            [
              charging.length > 0 && {
                kind: "records",
                rows: charging.map((place) =>
                  record({
                    key: place.key,
                    title: place.label,
                    badge: place.fast ? "DC" : "AC",
                    detail: f.t(
                      "{0} · {1} kWh",
                      plural(place.sessions, "charge", "charges", f),
                      f.number(place.addedKwh),
                    ),
                    value:
                      place.cost === null
                        ? f.t("No cost")
                        : `${f.cost(place.cost)} · ${f.cost(place.cost / place.addedKwh)}/kWh`,
                  }),
                ),
              },
            ],
            null,
            f.t,
          ),
          panel(
            f.t("Frequent routes"),
            [
              routes.length > 0
                ? {
                    kind: "records",
                    rows: routes.map((route) =>
                      record({
                        key: route.key,
                        title: `${route.from} → ${route.to}`,
                        value: `${route.drives} ${f.t("drives")}`,
                        detail: [
                          f.distance(route.typicalKm),
                          f.duration(route.typicalMin),
                          route.whPerKm === null
                            ? null
                            : f.efficiency(route.whPerKm),
                          f.t("usually at {0}", f.hour(route.usualHour)),
                        ]
                          .filter(Boolean)
                          .join(" · "),
                        note: f.t(
                          "Last drive {0}",
                          f.dayInline(route.lastAt, now),
                        ),
                        links: [
                          {
                            label: f.t(
                              "Fastest {0}",
                              f.duration(route.fastestMin),
                            ),
                            target: { kind: "drive", id: route.fastestId },
                          },
                          {
                            label: f.t(
                              "Slowest {0}",
                              f.duration(route.slowestMin),
                            ),
                            target: { kind: "drive", id: route.slowestId },
                          },
                        ],
                      }),
                    ),
                  }
                : {
                    kind: "note",
                    text: f.t("No route with 3 drives or more in this period."),
                  },
            ],
            f.t("3 drives or more"),
            f.t,
          ),
        ],
      },
      {
        title: f.t("Visited"),
        subtitle: f.t(
          "The countries, states, and cities where a drive or a charge started or ended.",
        ),
        period: false,
        panels: [
          panel(
            f.t("Areas"),
            [
              {
                kind: "stats",
                stats: [
                  areaStat(f.t("Countries"), input.areas.countries),
                  areaStat(f.t("States"), input.areas.states),
                  areaStat(f.t("Cities"), input.areas.cities),
                ],
              },
            ],
            null,
            f.t,
          ),
          areaPanel(f.t("Top countries"), input.areas.countries, f),
          areaPanel(f.t("Top states"), input.areas.states, f),
          areaPanel(f.t("Top cities"), input.areas.cities, f),
          panel(
            f.t("Every road driven"),
            [
              !showMaps
                ? { kind: "note", text: f.t("Maps are off in Settings.") }
                : input.roads.length > 0 && {
                    kind: "routes",
                    routes: input.roads,
                  },
            ],
            f.t("All records"),
            f.t,
          ),
        ].filter((item): item is AppPanel => item !== null),
      },
      {
        title: f.t("Saved places"),
        subtitle: f.t(
          "TeslaMate names a place and sets its charging cost with a geofence.",
        ),
        period: false,
        panels: [
          panel(
            f.t("Geofences"),
            [
              geofences.length > 0
                ? {
                    kind: "records",
                    rows: geofences.map((fence) => {
                      const visits =
                        figures.visitsByFence.get(fence.id)?.visits ?? 0;
                      const charges = figures.chargesByFence.get(fence.id);
                      return record({
                        key: String(fence.id),
                        title: fence.name,
                        value:
                          fence.costPerUnit === null
                            ? f.t("Price not set")
                            : `${f.cost(fence.costPerUnit)}/kWh${
                                fence.sessionFee
                                  ? f.t(
                                      " + {0} per session",
                                      f.cost(fence.sessionFee),
                                    )
                                  : ""
                              }`,
                        detail: [
                          f.t(
                            "{0} {1} radius",
                            f.number(toElevation(fence.radius, settings)),
                            f.units.elevation,
                          ),
                          plural(visits, "visit", "visits", f),
                          charges
                            ? f.t("{0} kWh charged", f.number(charges.addedKwh))
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      });
                    }),
                  }
                : { kind: "note", text: f.t("No saved places yet.") },
            ],
            null,
            f.t,
          ),
        ],
      },
    ],
  };
}
