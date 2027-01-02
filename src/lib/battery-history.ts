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

function eligible(reading: BatteryHistoryReading): boolean {
  return !(
    reading.ratedRangeKm === null ||
    reading.usableLevel === null ||
    reading.usableLevel <= 0 ||
    reading.usableLevel > 100 ||
    !Number.isFinite(reading.ratedRangeKm) ||
    reading.ratedRangeKm <= 0
  );
}

function pointOf(
  reading: BatteryHistoryReading,
  rate: number,
): BatteryCapacityPoint {
  const ratedRangeKm = reading.ratedRangeKm!;
  const usableLevel = reading.usableLevel!;
  return {
    at: reading.at,
    chargeId: reading.id,
    addedKwh: reading.addedKwh,
    outsideC: reading.outsideC,
    odometerKm: reading.odometerKm,
    kwh: (ratedRangeKm * rate * 100) / usableLevel,
    rangeKm:
      reading.rangeKm === null ? NaN : (reading.rangeKm * 100) / usableLevel,
    usableLevel,
    limited: reading.limited ?? false,
  };
}

export function batteryHistoricalEstimates(
  readings: BatteryHistoryReading[],
  usableKwhNew: number | null,
  now: Date,
) {
  const sorted = readings
    .filter((row) => Number.isFinite(row.at.getTime()) && row.at <= now)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id - b.id);
  const rateCounts = new Map<number, number>();
  let modeRate: number | undefined;
  let modeCount = 0;
  let cacheValid = false;
  let cachedUpTo = -1;
  let activeRate = 0;
  let firstTen: BatteryCapacityPoint[] = [];
  let tail: BatteryCapacityPoint[] = [];
  let candidateCount = 0;
  let lastChargeId: number | undefined;
  let lastPoint: BatteryCapacityPoint | undefined;
  let bestKwh = 0;
  const append = (point: BatteryCapacityPoint) => {
    if (firstTen.length < 10) firstTen.push(point);
    else {
      tail.push(point);
      if (tail.length > 5) tail.shift();
    }
    candidateCount += 1;
    lastChargeId = point.chargeId;
    lastPoint = point;
    bestKwh = Math.max(bestKwh, point.kwh);
  };
  const rebuild = (rate: number, upTo: number) => {
    firstTen = [];
    tail = [];
    candidateCount = 0;
    lastChargeId = undefined;
    lastPoint = undefined;
    bestKwh = 0;
    activeRate = rate;
    for (let index = 0; index <= upTo; index += 1) {
      const item = sorted[index]!;
      if (belowThreshold(item.addedKwh, rate) || !eligible(item)) continue;
      append(pointOf(item, rate));
    }
    cachedUpTo = upTo;
    cacheValid = true;
  };
  const history: {
    point: BatteryCapacityPoint;
    estimate: NonNullable<ReturnType<typeof batteryCapacity>>;
  }[] = [];
  for (const [index, row] of sorted.entries()) {
    if (row.rate !== null && Number.isFinite(row.rate) && row.rate > 0) {
      const count = (rateCounts.get(row.rate) ?? 0) + 1;
      rateCounts.set(row.rate, count);
      if (
        modeRate === undefined ||
        count > modeCount ||
        (count === modeCount && row.rate < modeRate)
      ) {
        modeRate = row.rate;
        modeCount = count;
      }
    }
    const rate = modeRate ?? row.fallbackRate;
    if (rate === null || !Number.isFinite(rate) || rate <= 0) continue;
    const passes = !belowThreshold(row.addedKwh, rate);
    if (!cacheValid || activeRate !== rate || cachedUpTo !== index - 1) {
      rebuild(rate, index);
    } else if (passes && eligible(row)) {
      append(pointOf(row, rate));
      cachedUpTo = index;
    } else {
      cachedUpTo = index;
    }
    if (!passes) continue;
    if (lastChargeId !== row.id || !lastPoint) continue;
    const selected = candidateCount <= 10 ? firstTen : [...firstTen, ...tail];
    const estimate = batteryCapacity(selected, usableKwhNew);
    if (estimate)
      history.push({
        point: lastPoint,
        estimate: {
          ...estimate,
          sampleCount: candidateCount,
          bestKwh,
        },
      });
  }
  return history;
}
