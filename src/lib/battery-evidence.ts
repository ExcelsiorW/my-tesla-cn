import type { BatteryCapacityPoint } from "./battery-capacity-sql";
import { batteryCapacity, initialCharges } from "./insights";
import {
  sameBatteryReference,
  type batteryHistoricalEstimates,
} from "./battery-history";

const dayMs = 86_400_000;

export type BatteryEvidence = ReturnType<typeof batteryEvidence>;

export function batteryEvidence(
  points: BatteryCapacityPoint[],
  usableKwhNew: number | null,
  now: Date,
  historicalEstimates?: ReturnType<typeof batteryHistoricalEstimates>,
) {
  const sorted = points
    .filter(
      (point) =>
        Number.isFinite(point.at.getTime()) &&
        point.at <= now &&
        Number.isFinite(point.kwh) &&
        point.kwh > 0 &&
        point.usableLevel > 0 &&
        point.usableLevel <= 100,
    )
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  let bestKwh = 0;
  const reconstructed = sorted.map((point, index) => {
    bestKwh = Math.max(bestKwh, point.kwh);
    const input =
      index < initialCharges
        ? sorted.slice(0, index + 1)
        : [
            ...sorted.slice(0, initialCharges),
            ...sorted.slice(Math.max(initialCharges, index - 4), index + 1),
          ];
    const estimate = batteryCapacity(input, usableKwhNew)!;
    return {
      point,
      estimate: { ...estimate, sampleCount: index + 1, bestKwh },
    };
  });
  const history = historicalEstimates ?? reconstructed;
  const current = batteryCapacity(sorted, usableKwhNew);
  const recent = sorted.slice(-5);
  const samples = sorted.map((point, index) => {
    const recentIndex = index - (sorted.length - recent.length);
    return {
      point,
      weight:
        recentIndex < 0
          ? 0
          : (recentIndex + 1) * point.usableLevel * (point.limited ? 0.5 : 1),
    };
  });
  const limited = recent.filter((point) => point.limited).length;
  const coverage =
    sorted.length < 3
      ? "insufficient"
      : recent.length === 5 && recent.length - limited >= 3
        ? "adequate"
        : "limited";
  const before = history.findLast(
    ({ point }) => point.at.getTime() <= now.getTime() - 90 * dayMs,
  );
  const comparison =
    before &&
    current &&
    before.estimate.healthPercent !== null &&
    current.healthPercent !== null &&
    sameBatteryReference(before.estimate, current) &&
    current.lastAt > before.point.at
      ? {
          at: before.point.at,
          previous: before.estimate.healthPercent,
          change: current.healthPercent - before.estimate.healthPercent,
        }
      : null;
  const first = history[0];
  const last = history.at(-1);
  const odometers = history.map(({ point }) => point.odometerKm);
  const validOdometers = odometers.every(
    (km, i) =>
      km !== null &&
      Number.isFinite(km) &&
      km >= 0 &&
      (i === 0 || km >= odometers[i - 1]!),
  );
  const distance =
    validOdometers && first && last
      ? last.point.odometerKm! - first.point.odometerKm!
      : 0;
  const perTenThousandKm =
    distance >= 10_000 && first && last
      ? ((last.estimate.nowKwh - first.estimate.nowKwh) / distance) * 10_000
      : null;
  return {
    current,
    coverage,
    limited,
    samples,
    history,
    comparison,
    perTenThousandKm,
  };
}
