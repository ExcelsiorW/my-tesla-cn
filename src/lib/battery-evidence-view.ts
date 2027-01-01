import type { Formatter } from "./format";
import type { BatteryEvidence } from "./battery-evidence";
import type { BatteryChargingContext } from "./battery-context-sql";
import { localParts } from "./date-format";

export type BatteryAxis = "date" | "distance";
export type BatteryTemperature = "all" | "cold" | "warm" | "unknown";

export function batteryChartChoices(f: Formatter) {
  return {
    axes: [
      { id: "date" as const, label: f.t("Date") },
      { id: "distance" as const, label: f.t("Odometer") },
    ],
    temperatures: [
      { id: "all" as const, label: f.t("All") },
      { id: "cold" as const, label: `< ${f.temperature(15)}` },
      { id: "warm" as const, label: `≥ ${f.temperature(15)}` },
      { id: "unknown" as const, label: f.t("Unknown") },
    ],
  };
}

export function batteryChartRows(
  evidence: BatteryEvidence,
  f: Formatter,
  axis: BatteryAxis,
  temperature: BatteryTemperature,
) {
  const { history } = evidence;
  const odometers = history.map(({ point }) => point.odometerKm);
  if (
    axis === "distance" &&
    !odometers.every(
      (km, i) =>
        km !== null &&
        Number.isFinite(km) &&
        km >= 0 &&
        (i === 0 || km >= odometers[i - 1]!),
    )
  )
    return [];
  const rows = history
    .filter(({ point }) => {
      const value = point.outsideC;
      if (temperature === "all") return true;
      if (temperature === "unknown")
        return value == null || !Number.isFinite(value);
      if (value == null || !Number.isFinite(value)) return false;
      return temperature === "cold" ? value < 15 : value >= 15;
    })
    .map(({ point, estimate }) => ({
      x:
        axis === "date"
          ? point.at.getTime()
          : f.distanceValue(point.odometerKm)!,
      kwh: Math.round(estimate.nowKwh * 10) / 10,
    }));
  return axis === "distance" && rows.length > 0 && rows[0]!.x === rows.at(-1)!.x
    ? []
    : rows;
}

export function evidenceDate(at: Date, f: Formatter): string {
  const date = f.date(at);
  return f.settings.dateOrder === "iso"
    ? date
    : `${date} (${localParts(at, f.timeZone).year})`;
}

export function batteryEvidenceView(
  evidence: BatteryEvidence,
  f: Formatter,
  charging?: BatteryChargingContext | null,
) {
  const { t } = f;
  const { current, comparison, samples, limited, coverage, perTenThousandKm } =
    evidence;
  const weighted = samples.filter(({ weight }) => weight > 0).reverse();
  const sampleNote =
    weighted.length < samples.length
      ? t(
          "Only the {0} most recent qualifying charges by end time count toward the current capacity estimate. Older charges have zero weight and are hidden.",
          weighted.length,
        )
      : null;
  const reference = !current
    ? t("A reference needs a qualifying charge.")
    : current.reference === "configured"
      ? t(
          "TeslaMate new-battery reference: {0} kWh.",
          f.number(current.referenceKwh, 1),
        )
      : current.reference === "provisional"
        ? t(
            "Provisional reference from the first {0} qualifying charges: {1} kWh. This is relative to early records.",
            current.sampleCount,
            f.number(current.referenceKwh, 1),
          )
        : t(
            "Reference from the first 10 qualifying charges: {0} kWh. This is relative to early records.",
            f.number(current.referenceKwh, 1),
          );
  const quality = t(
    "Coverage: {0} · {1} qualifying charges · {2} of the latest {3} downweighted.",
    t(
      coverage === "adequate"
        ? "Adequate"
        : coverage === "limited"
          ? "Limited"
          : "Insufficient",
    ),
    samples.length,
    limited,
    weighted.length,
  );
  const change = comparison
    ? t(
        "Since {0}: {1}% → {2}% ({3} percentage points).",
        evidenceDate(comparison.at, f),
        f.number(comparison.previous, 1),
        f.number(current!.healthPercent!, 1),
        f.number(comparison.change, 1),
      )
    : t(
        "90-day change unavailable: two comparable estimates and a new sample are needed.",
      );
  const distance =
    perTenThousandKm === null
      ? t(
          "Distance trend unavailable: complete, nondecreasing odometer readings spanning at least 10,000 km are needed.",
        )
      : t(
          "Capacity change: {0} kWh per 10,000 km.",
          f.number(perTenThousandKm, 2),
        );
  const notes = [
    reference,
    quality,
    t(
      "The estimate uses a weighted median. If one sample has at least half the weight, it uses the ordinary median instead.",
    ),
    current
      ? t("Latest qualifying charge: {0}.", evidenceDate(current.lastAt, f))
      : t("No qualifying charges yet."),
    current
      ? t(
          "Recent individual estimates range from {0} to {1} kWh.",
          f.number(current.recentLowKwh, 1),
          f.number(current.recentHighKwh, 1),
        )
      : null,
    t("Coverage describes the samples, not measurement accuracy."),
    change,
    comparison &&
    current &&
    Math.abs(comparison.change) <
      ((current.recentHighKwh - current.recentLowKwh) / current.referenceKwh) *
        100
      ? t(
          "The change is smaller than the recent sample variation. Continue observing later charges.",
        )
      : null,
    distance,
    charging && charging.knownKwh > 0
      ? t(
          "DC fast charging was {0}% of classified energy during this trend ({1} kWh classified; {2} kWh unclassified).",
          f.number((charging.dcKwh / charging.knownKwh) * 100, 1),
          f.number(charging.knownKwh, 1),
          f.number(charging.unknownKwh, 1),
        )
      : t("DC fast charging share is unavailable for this trend."),
    t("Temperature and charging habits are context, not evidence of cause."),
  ].filter((note): note is string => note !== null);
  return {
    notes,
    sampleNote,
    samples: weighted.map(({ point, weight }) => ({
      id: point.chargeId,
      title: evidenceDate(point.at, f),
      value: `${f.number(point.kwh, 1)} kWh`,
      detail: t(
        "Added {0} · usable {1}% · weight {2}",
        point.addedKwh === undefined
          ? "—"
          : `${f.number(point.addedKwh, 1)} kWh`,
        point.usableLevel,
        f.number(weight, 1),
      ),
      note: [
        point.limited
          ? t("Weight halved for heating or reduced usable level")
          : null,
        point.outsideC == null
          ? null
          : t("Outside {0}", f.temperature(point.outsideC)),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  };
}
