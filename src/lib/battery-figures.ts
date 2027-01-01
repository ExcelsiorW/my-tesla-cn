import { english, type Translate } from "./language";
import { assessBatteryHealth, type Assessment } from "./assessment";
import type { BatteryCapacityPoint } from "./battery-capacity-sql";
import type { BatteryNow, BatteryTotals } from "./battery-data";
import type { Formatter } from "./format";
import {
  batteryCapacity,
  healthCharges,
  initialCharges,
  levelHistogram,
  median,
  type BatteryCapacity,
  type IdlePeriod,
} from "./insights";

export function batteryFigures(
  capacity: BatteryCapacityPoint[],
  latest: BatteryNow,
  totals: BatteryTotals,
  usableKwhNew: number | null,
) {
  const estimate = batteryCapacity(capacity, usableKwhNew);
  return {
    estimate,
    health: estimate?.healthPercent ?? null,
    bestRange: capacity.length
      ? Math.max(...capacity.map((point) => point.rangeKm))
      : null,
    rangeNow:
      median(capacity.slice(-5).map((point) => point.rangeKm)) ??
      latest.rangeAt100Km,
    cycles: estimate ? totals.addedKwh / estimate.bestKwh : null,
    efficiency: totals.usedKwh ? totals.addedKwh / totals.usedKwh : null,
    totalCharged: totals.acKwh + totals.dcKwh,
  };
}

function missingChargesText(
  missing: number,
  minimumKwh: number | null,
  f: Formatter,
): string {
  const t = f.t;

  const count = missing < healthCharges ? t("{0} more", missing) : `${missing}`;
  const charges = t(missing === 1 ? "charge" : "charges");
  return minimumKwh === null
    ? t("Needs {0} long {1}", count, charges)
    : t(
        "Needs {0} {1} of {2} kWh or more",
        count,
        charges,
        f.number(minimumKwh, Number.isInteger(minimumKwh) ? 0 : 1),
      );
}

function healthAssessment(
  estimate: BatteryCapacity,
  health: number,
  odometerKm: number | null,
  f: Formatter,
): Assessment {
  const t = f.t;
  const share = `${f.number(health, 1)}%`;
  const reference = f.number(estimate.referenceKwh, 1);
  const method = t(
    "The estimate gives more weight to recent charges and higher usable levels. Battery heating or reduced usable charge lowers the weight.",
  );
  if (estimate.reference === "configured") {
    const fleet = assessBatteryHealth(health, odometerKm, f);
    const baseline = t(
      "TeslaMate lists {0} kWh of usable capacity when new.",
      reference,
    );
    return {
      verdict: fleet?.verdict ?? t("Estimated battery health"),
      tone: fleet?.tone ?? "typical",
      meaning: [
        fleet?.meaning ?? t("Estimated capacity retention is {0}.", share),
        method,
      ].join(" "),
      expected: [baseline, fleet?.expected].filter(Boolean).join(" "),
    };
  }
  const early = t(
    "The baseline is the median of the first {0} qualifying charges ({1} kWh).",
    Math.min(estimate.sampleCount, initialCharges),
    reference,
  );
  const note =
    estimate.reference === "provisional"
      ? t(
          "The baseline can change until there are {0} qualifying charges.",
          initialCharges,
        )
      : t(
          "For a comparison with a new battery, set its original usable capacity in TeslaMate.",
        );
  return {
    verdict: t("Compared with early records"),
    tone: "typical",
    meaning: [
      t("Estimated capacity is {0} of the early baseline.", share),
      method,
    ].join(" "),
    expected: [early, note].join(" "),
  };
}

export function batteryHealthDetails(
  estimate: BatteryCapacity | null,
  minimumKwh: number | null,
  odometerKm: number | null,
  f: Formatter,
) {
  const t = f.t;
  const baseline = estimate ? f.number(estimate.referenceKwh, 1) : null;
  const referenceDetail =
    baseline === null
      ? null
      : estimate?.reference === "configured"
        ? t("When new {0} kWh", baseline)
        : estimate?.reference === "provisional"
          ? t("Provisional {0} kWh", baseline)
          : t("Baseline {0} kWh", baseline);
  if (!estimate || estimate.healthPercent === null) {
    return {
      detail: missingChargesText(
        estimate?.missingCharges ?? healthCharges,
        minimumKwh,
        f,
      ),
      referenceDetail,
      assessment: null,
      caption: null,
    };
  }
  const { recentCount, sampleCount, lastAt, recentLowKwh, recentHighKwh } =
    estimate;
  const percent = (kwh: number) =>
    `${f.number(Math.min(100, (kwh / estimate.referenceKwh) * 100), 1)}%`;
  const low = percent(recentLowKwh);
  const high = percent(recentHighKwh);
  return {
    detail:
      recentCount === sampleCount
        ? t("From {0} charges", sampleCount)
        : t("Last {0} of {1} charges", recentCount, sampleCount),
    referenceDetail,
    assessment: healthAssessment(
      estimate,
      estimate.healthPercent,
      odometerKm,
      f,
    ),
    caption:
      low === high
        ? t("Last qualifying charge on {0}", f.date(lastAt))
        : t(
            "Through {0} · Last {1} estimates ranged from {2} to {3}",
            f.date(lastAt),
            recentCount,
            low,
            high,
          ),
  };
}

export function levelChargeHistogram(
  charges: { startLevel: number; endLevel: number }[],
): { level: number; start: number; end: number }[] {
  const startBuckets = levelHistogram(charges.map((row) => row.startLevel));
  const endBuckets = levelHistogram(charges.map((row) => row.endLevel));
  return startBuckets.map((bucket, index) => ({
    level: bucket.level,
    start: bucket.count,
    end: endBuckets[index]?.count ?? 0,
  }));
}

export function idleWatts(period: IdlePeriod): number | null {
  const hours = period.durationS / 3600;
  return period.energyKwh === null ? null : (period.energyKwh / hours) * 1000;
}

const dayMs = 24 * 60 * 60 * 1000;

export function chargeAdvice(
  lfp: boolean,
  charges: { endLevel: number; endAt: Date }[],
  now: Date,
  t: Translate = english,
): { advice: string; detail: string | null } {
  if (lfp) {
    const lastFull = charges
      .filter((charge) => charge.endLevel >= 99)
      .reduce<Date | null>(
        (latest, charge) =>
          latest && latest >= charge.endAt ? latest : charge.endAt,
        null,
      );
    const days = lastFull
      ? Math.floor((now.getTime() - lastFull.getTime()) / dayMs)
      : null;
    return {
      advice: t(
        "This car has an LFP battery. Tesla recommends a charge limit of 100%, and a full charge at least once a week.",
      ),
      detail:
        days === null
          ? charges.length
            ? t("No full charge in this period.")
            : null
          : days === 0
            ? t("The last full charge was today.")
            : t(
                "The last full charge was {0} {1} ago.",
                days,
                t(days === 1 ? "day" : "days"),
              ),
    };
  }
  const high = charges.filter((charge) => charge.endLevel > 90).length;
  return {
    advice: t(
      "Tesla recommends a daily charge limit of 80 to 90% for this battery, and 100% only before a long trip.",
    ),
    detail: charges.length
      ? t(
          "{0} of {1} {2} in this period ended above 90%.",
          high,
          charges.length,
          t(charges.length === 1 ? "charge" : "charges"),
        )
      : null,
  };
}
