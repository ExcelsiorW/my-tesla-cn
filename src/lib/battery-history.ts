import type { BatteryCapacityPoint } from "./battery-capacity-sql";
import { batteryCapacity, type BatteryCapacity } from "./insights";

export type BatteryHistoryReading = {
  at: Date;
  id: number;
  addedKwh: number;
  outsideC: number | null;
  odometerKm: number | null;
  rate: number | null;
  fallbackRate: number | null;
  ratedRangeKm: number | null;
  rangeKm: number | null;
  usableLevel: number | null;
  limited: boolean | null;
};

export function sameBatteryReference(a: BatteryCapacity, b: BatteryCapacity) {
  return (
    a.reference !== "provisional" &&
    a.reference === b.reference &&
    Math.abs(a.referenceKwh - b.referenceKwh) <=
      Math.max(a.referenceKwh, b.referenceKwh) * Number.EPSILON * 8
  );
}

function belowThreshold(addedKwh: number, rate: number): boolean {
  const threshold = rate * 100;
  return (
    !Number.isFinite(addedKwh) ||
    threshold - addedKwh > Math.max(1, threshold) * 1e-12
  );
}

export function batteryHistoricalEstimates(
  readings: BatteryHistoryReading[],
  usableKwhNew: number | null,
  now: Date,
) {
  const sorted = readings
    .filter((row) => Number.isFinite(row.at.getTime()) && row.at <= now)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id - b.id);
  const rates = new Map<number, number>();
  const history: {
    point: BatteryCapacityPoint;
    estimate: NonNullable<ReturnType<typeof batteryCapacity>>;
  }[] = [];
  for (const [index, row] of sorted.entries()) {
    if (row.rate !== null && Number.isFinite(row.rate) && row.rate > 0)
      rates.set(row.rate, (rates.get(row.rate) ?? 0) + 1);
    const rate =
      [...rates].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ??
      row.fallbackRate;
    if (
      rate === null ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      belowThreshold(row.addedKwh, rate)
    )
      continue;
    const candidates: BatteryCapacityPoint[] = sorted
      .slice(0, index + 1)
      .flatMap((item) => {
        if (
          belowThreshold(item.addedKwh, rate) ||
          item.ratedRangeKm === null ||
          item.usableLevel === null ||
          item.usableLevel <= 0 ||
          item.usableLevel > 100 ||
          !Number.isFinite(item.ratedRangeKm) ||
          item.ratedRangeKm <= 0
        )
          return [];
        return [
          {
            at: item.at,
            chargeId: item.id,
            addedKwh: item.addedKwh,
            outsideC: item.outsideC,
            odometerKm: item.odometerKm,
            kwh: (item.ratedRangeKm * rate * 100) / item.usableLevel,
            rangeKm:
              item.rangeKm === null
                ? NaN
                : (item.rangeKm * 100) / item.usableLevel,
            usableLevel: item.usableLevel,
            limited: item.limited ?? false,
          },
        ];
      });
    if (candidates.at(-1)?.chargeId !== row.id) continue;
    const selected =
      candidates.length <= 10
        ? candidates
        : [
            ...candidates.slice(0, 10),
            ...candidates.slice(Math.max(10, candidates.length - 5)),
          ];
    const estimate = batteryCapacity(selected, usableKwhNew);
    if (estimate)
      history.push({
        point: candidates.at(-1)!,
        estimate: {
          ...estimate,
          sampleCount: candidates.length,
          bestKwh: candidates.reduce(
            (best, point) => Math.max(best, point.kwh),
            0,
          ),
        },
      });
  }
  return history;
}
