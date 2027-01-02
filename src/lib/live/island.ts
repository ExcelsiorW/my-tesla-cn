import type { LiveIcon, LiveTone } from "../app/contract";
import type { Formatter } from "../format";
import type { Translate } from "../language";
import type { Preferences } from "../preferences";
import { gearTitles, updateTitles } from "./tiles";
import { toSpeed } from "../units";
import { updatePhase, type LiveView } from "./view";

export type RawIslandActivity =
  | { kind: "driving"; gear: string; speedKmh: number | null }
  | { kind: "charging"; powerKw: number | null; fullAtMs: number | null }
  | {
      kind: "software";
      phase: "ready" | "downloading" | "installing";
      percent: number | null;
      version: string | null;
    };

export type SerializedIslandActivity = {
  key: "driving" | "charging" | "software";
  icon: LiveIcon;
  title: string;
  value: string | null;
  tone: LiveTone;
  progress: number | null;
  fullAtMs: number | null;
};

export type IslandActivity = SerializedIslandActivity;

export type IslandFormatOptions = {
  distance: Preferences["distance"];
  numberStyle: Preferences["numberStyle"];
  t: Translate;
};

const chargingStates = new Set(["Charging", "Starting"]);

const numberLocales: Record<Preferences["numberStyle"], string> = {
  "comma-dot": "en-US",
  "dot-comma": "de-DE",
  "space-comma": "fr-FR",
};

export function rawIslandActivity(view: LiveView): RawIslandActivity | null {
  if (view.driving) {
    return {
      kind: "driving",
      gear: view.driving.gear,
      speedKmh: view.driving.speedKmh,
    };
  }
  const charge = view.charging;
  if (charge.state !== null && chargingStates.has(charge.state)) {
    return {
      kind: "charging",
      powerKw: charge.powerKw,
      fullAtMs: charge.fullAt?.getTime() ?? null,
    };
  }
  const phase = updatePhase(view.software);
  if (phase.kind === "current") return null;
  const percent = phase.kind === "ready" ? null : phase.percent;
  return {
    kind: "software",
    phase: phase.kind,
    percent,
    version: view.software.updateVersion,
  };
}

function numberText(
  value: number,
  digits: number,
  numberStyle: Preferences["numberStyle"],
): string {
  return new Intl.NumberFormat(numberLocales[numberStyle], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    signDisplay: "negative",
  }).format(value);
}

export function formatIslandActivity(
  raw: RawIslandActivity,
  options: IslandFormatOptions,
): SerializedIslandActivity {
  const { distance, numberStyle, t } = options;
  if (raw.kind === "driving") {
    const unit = distance === "mi" ? "mph" : "km/h";
    return {
      key: "driving",
      icon: "gauge",
      title: t(gearTitles[raw.gear] ?? "Driving"),
      value:
        raw.speedKmh === null
          ? null
          : `${numberText(toSpeed(raw.speedKmh, { distance }), 0, numberStyle)} ${unit}`,
      tone: "active",
      progress: null,
      fullAtMs: null,
    };
  }
  if (raw.kind === "charging") {
    return {
      key: "charging",
      icon: "plug-zap",
      title: t("Charging"),
      value:
        raw.powerKw === null
          ? null
          : `${numberText(raw.powerKw, 0, numberStyle)} kW`,
      tone: "charge",
      progress: null,
      fullAtMs: raw.fullAtMs,
    };
  }
  return {
    key: "software",
    icon: "download",
    title: t(updateTitles[raw.phase]),
    value: raw.percent === null ? raw.version : `${Math.round(raw.percent)}%`,
    tone: "active",
    progress:
      raw.percent === null ? null : Math.min(100, Math.max(0, raw.percent)),
    fullAtMs: null,
  };
}

export function islandActivity(
  view: LiveView,
  f: Formatter,
): IslandActivity | null {
  const raw = rawIslandActivity(view);
  if (!raw) return null;
  return formatIslandActivity(raw, {
    distance: f.settings.distance,
    numberStyle: f.settings.numberStyle,
    t: f.t,
  });
}
