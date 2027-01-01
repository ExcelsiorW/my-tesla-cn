import { english, type Translate } from "../language";
import type { LiveIcon, LiveTone } from "../app/contract";
import type { Formatter } from "../format";
import { updatePhase, type LiveView } from "./view";

export type LiveTile = {
  key: string;
  icon: LiveIcon;
  title: string;
  detail: string | null;
  tone: LiveTone;
  fullAt: Date | null;
};

type TileInput = Omit<LiveTile, "detail" | "tone" | "fullAt"> &
  Partial<Pick<LiveTile, "detail" | "tone" | "fullAt">>;

function tile(input: TileInput): LiveTile {
  return { detail: null, tone: "normal", fullAt: null, ...input };
}

function joined(parts: (string | null | false | undefined)[]): string | null {
  const kept = parts.filter((part): part is string => Boolean(part));
  return kept.length ? kept.join(" · ") : null;
}

function percent(value: number | null): string | null {
  return value === null ? null : `${Math.round(value)}%`;
}

function lockTile(view: LiveView, t: Translate = english): LiveTile | null {
  if (view.locked === null) return null;
  return tile({
    key: "lock",
    icon: view.locked ? "lock" : "lock-open",
    title: view.locked ? t("Locked") : t("Unlocked"),
    detail: joined([
      view.sentryMode === true && t("Sentry Mode on"),
      view.sentryMode === false && t("Sentry Mode off"),
      view.userPresent === true && t("Someone inside"),
    ]),
    tone: view.locked || view.userPresent ? "normal" : "warning",
  });
}

function openingsTile(view: LiveView, t: Translate = english): LiveTile | null {
  if (!view.openingsKnown) return null;
  const open = view.openParts.map((part) => t(part));
  if (open.length === 0) {
    return tile({
      key: "openings",
      icon: "door-closed",
      title: t("All closed"),
      detail: t("Doors, windows, and trunks"),
    });
  }
  return tile({
    key: "openings",
    icon: "door-open",
    title:
      open.length === 1 ? t("{0} open", open[0]) : t("{0} open", open.length),
    detail: open.length === 1 ? null : open.join(", "),
    tone: "warning",
  });
}

function chargingTile(view: LiveView, f: Formatter): LiveTile | null {
  const t = f.t;

  const charge = view.charging;
  if (charge.pluggedIn === null && charge.state === null) return null;
  const limit =
    charge.limitPercent === null
      ? null
      : t("Limit {0}", percent(charge.limitPercent) ?? "");
  if (charge.state === "Charging" || charge.state === "Starting") {
    return tile({
      key: "charging",
      icon: "plug-zap",
      title: t("Charging"),
      detail: joined([
        charge.powerKw !== null && `${f.number(charge.powerKw)} kW`,
        limit,
      ]),
      tone: "charge",
      fullAt: charge.fullAt,
    });
  }
  if (charge.state === "Complete") {
    return tile({
      key: "charging",
      icon: "plug",
      title: t("Charge complete"),
      detail: limit,
      tone: "charge",
    });
  }
  if (charge.pluggedIn) {
    const title =
      charge.state === "Stopped"
        ? t("Charging stopped")
        : charge.state === "NoPower"
          ? t("No power")
          : t("Plugged in");
    return tile({
      key: "charging",
      icon: "plug",
      title,
      detail: joined([
        charge.scheduledStart &&
          t("Starts at {0}", f.clock(charge.scheduledStart)),
        limit,
      ]),
      tone: charge.state === "NoPower" ? "warning" : "normal",
    });
  }
  return tile({
    key: "charging",
    icon: "unplug",
    title: t("Not plugged in"),
    detail: joined([limit, charge.portOpen === true && t("Port open")]),
  });
}

const keeperModes: Record<string, string> = {
  on: "Keep climate on",
  dog: "Dog Mode",
  camp: "Camp Mode",
};

function climateTile(view: LiveView, f: Formatter): LiveTile | null {
  const t = f.t;

  const climate = view.climate;
  if (climate.on === null && climate.preconditioning === null) return null;
  const keeper = climate.keeperMode
    ? keeperModes[climate.keeperMode]
    : undefined;
  return tile({
    key: "climate",
    icon: "fan",
    title: climate.preconditioning
      ? t("Preconditioning")
      : keeper
        ? t(keeper)
        : climate.on
          ? t("Climate on")
          : t("Climate off"),
    detail:
      climate.insideTemp === null
        ? null
        : t("Cabin {0}", f.temperature(climate.insideTemp)),
    tone: climate.on || climate.preconditioning ? "active" : "normal",
  });
}

export const updateTitles = {
  ready: "Update ready",
  downloading: "Downloading update",
  installing: "Installing update",
};

function softwareTile(view: LiveView, t: Translate = english): LiveTile | null {
  const software = view.software;
  if (software.version === null) return null;
  const phase = updatePhase(software);
  if (phase.kind === "current") {
    return tile({
      key: "software",
      icon: "badge-check",
      title: t("Up to date"),
      detail: software.version,
    });
  }
  return tile({
    key: "software",
    icon: "download",
    title: t(updateTitles[phase.kind]),
    detail: joined([
      software.updateVersion,
      phase.kind !== "ready" && percent(phase.percent),
    ]),
    tone: "active",
  });
}

export const gearTitles: Record<string, string> = {
  D: "Driving",
  R: "Reversing",
  N: "In neutral",
};

function drivingTile(view: LiveView, f: Formatter): LiveTile | null {
  const t = f.t;

  if (!view.driving) return null;
  return tile({
    key: "driving",
    icon: "gauge",
    title: t(gearTitles[view.driving.gear] ?? "Driving"),
    detail: joined([
      view.driving.speedKmh !== null && f.speed(view.driving.speedKmh),
      view.driving.powerKw !== null && `${f.number(view.driving.powerKw)} kW`,
    ]),
    tone: "active",
  });
}

function routeTile(view: LiveView, f: Formatter): LiveTile | null {
  const t = f.t;

  const route = view.route;
  if (!route) return null;
  return tile({
    key: "route",
    icon: "navigation",
    title:
      f.settings.addressDetail === "full"
        ? t("To {0}", route.destination)
        : t("Navigation"),
    detail: joined([
      route.minutesToArrival !== null && f.duration(route.minutesToArrival),
      route.distanceKm !== null && f.distance(route.distanceKm),
      route.batteryAtArrival !== null &&
        t("{0} on arrival", percent(route.batteryAtArrival) ?? ""),
      (route.trafficDelayMin ?? 0) >= 1 &&
        t("+{0} traffic", f.duration(route.trafficDelayMin)),
    ]),
    tone: "active",
  });
}

export function liveTiles(view: LiveView, f: Formatter): LiveTile[] {
  return [
    drivingTile(view, f),
    routeTile(view, f),
    lockTile(view, f.t),
    openingsTile(view, f.t),
    chargingTile(view, f),
    climateTile(view, f),
    softwareTile(view, f.t),
  ].filter((entry): entry is LiveTile => entry !== null);
}

export function liveNotices(
  feed: {
    connected: boolean;
    view: LiveView;
  },
  t: Translate = english,
): string[] {
  const view = feed.view;
  return [
    !feed.connected && t("The live feed is offline. The values can be old."),
    view.tireWarnings.length > 0 &&
      t(
        "Check the tire pressure: {0}.",
        view.tireWarnings.map((tire) => t(tire)).join(", "),
      ),
    view.serviceMode === true && t("Service Mode is on."),
    view.healthy === false && t("The TeslaMate logger reports a problem."),
  ].filter((notice): notice is string => Boolean(notice));
}
