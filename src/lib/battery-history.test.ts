import { expect, test } from "bun:test";
import {
  batteryHistoricalEstimates,
  type BatteryHistoryReading,
} from "./battery-history";
import { batteryCapacity } from "./insights";

function reading(
  id: number,
  rate: number,
  addedKwh: number,
): BatteryHistoryReading {
  return {
    at: new Date(`2026-01-0${id}T00:00:00Z`),
    id,
    rate,
    addedKwh,
    outsideC: 10,
    odometerKm: id * 1000,
    fallbackRate: 0.14,
    ratedRangeKm: 320,
    rangeKm: 320,
    usableLevel: 80,
    limited: false,
  };
}

test("historical estimates use only rates and eligible charges available by each date", () => {
  const rows = [
    reading(1, 0.15, 15),
    reading(2, 0.15, 15),
    reading(3, 0.2, 20),
    reading(4, 0.2, 20),
    reading(5, 0.2, 20),
  ];
  const now = new Date("2027-01-01T00:00Z");
  const short = batteryHistoricalEstimates(rows.slice(0, 3), 100, now);
  const full = batteryHistoricalEstimates(rows, 100, now);
  expect(full.slice(0, 3)).toEqual(short);
  expect(full.map((row) => row.estimate.nowKwh)).toEqual([60, 60, 60, 60, 80]);
  expect(full.at(-1)?.estimate.sampleCount).toBe(3);
  expect(batteryHistoricalEstimates(rows, 100, rows[2]!.at)).toEqual(short);
});

test("a missing preferred range does not exclude a usable rated-capacity sample", () => {
  const row = { ...reading(1, 0.15, 15), rangeKm: null };
  expect(
    batteryHistoricalEstimates([row], 60, new Date("2027-01-01"))[0]?.estimate
      .nowKwh,
  ).toBe(60);
});

test("decimal thresholds retain exact qualifying sessions without admitting smaller charges", () => {
  const rows = [
    reading(1, 0.14, 14),
    reading(2, 0.14, 13.999),
    reading(3, 0.14, 14),
  ];
  const history = batteryHistoricalEstimates(rows, 60, new Date("2027-01-01"));
  expect(history.map((row) => row.point.chargeId)).toEqual([1, 3]);
  expect(history.at(-1)?.estimate.sampleCount).toBe(2);
});

function belowThreshold(addedKwh: number, rate: number): boolean {
  const threshold = rate * 100;
  return (
    !Number.isFinite(addedKwh) ||
    threshold - addedKwh > Math.max(1, threshold) * 1e-12
  );
}

function naiveEstimates(
  readings: BatteryHistoryReading[],
  usableKwhNew: number | null,
  now: Date,
) {
  const sorted = readings
    .filter((row) => Number.isFinite(row.at.getTime()) && row.at <= now)
    .sort((a, b) => a.at.getTime() - b.at.getTime() || a.id - b.id);
  const rates = new Map<number, number>();
  const history: ReturnType<typeof batteryHistoricalEstimates> = [];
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
    const candidates = sorted.slice(0, index + 1).flatMap((item) => {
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

function series(
  count: number,
  rateAt: (index: number) => number | null,
  addedAt?: (index: number, rate: number) => number,
): BatteryHistoryReading[] {
  const start = Date.UTC(2026, 0, 1);
  return Array.from({ length: count }, (_, index) => {
    const id = index + 1;
    const rate = rateAt(index);
    const base = rate === null ? 14 : rate * 100;
    return {
      at: new Date(start + index * 86_400_000),
      id,
      rate,
      addedKwh: addedAt?.(index, base) ?? (index % 5 === 0 ? base - 0.5 : base),
      outsideC: index % 4 === 0 ? null : 8 + (index % 10),
      odometerKm: 1000 + index * 250,
      fallbackRate: 0.14,
      ratedRangeKm: index % 7 === 0 ? null : 250 + (index % 30),
      rangeKm: index % 5 === 0 ? null : 260 + (index % 20),
      usableLevel: index % 11 === 0 ? 0 : 70 + (index % 25),
      limited: index % 6 === 0 ? null : index % 9 === 0,
    };
  });
}

const future = new Date("2028-01-01T00:00:00Z");

test("incremental estimates match the naive implementation on stable histories", () => {
  const rows = series(320, (index) =>
    index < 60 ? 0.15 : index < 140 ? 0.16 : index < 230 ? 0.18 : 0.16,
  );
  const fast = batteryHistoricalEstimates(rows, 62, future);
  const slow = naiveEstimates(rows, 62, future);
  expect(fast).toEqual(slow);
  expect(fast.length).toBeGreaterThan(100);
});

test("incremental estimates match on oscillating high and low rates", () => {
  const rows = series(
    240,
    (index) => (index % 2 === 0 ? 0.25 : 0.15),
    (index, base) => base - (index % 4 === 0 ? 1 : 0),
  );
  const fast = batteryHistoricalEstimates(rows, null, future);
  const slow = naiveEstimates(rows, null, future);
  expect(fast).toEqual(slow);
  expect(fast.length).toBeGreaterThan(80);
});

test("candidate counts from 10 through 16 keep the exact same selection", () => {
  const rows = series(
    18,
    () => 0.15,
    (index) => 15 + index * 0.001,
  ).map((row, index) => ({
    ...row,
    ratedRangeKm: 300 + index * 10,
    usableLevel: 80,
    rangeKm: 310 + index * 5,
  }));
  for (let count = 8; count <= 18; count += 1) {
    const prefix = rows.slice(0, count);
    const fast = batteryHistoricalEstimates(prefix, 60, future);
    const slow = naiveEstimates(prefix, 60, future);
    expect(fast).toEqual(slow);
    expect(fast.at(-1)?.estimate.sampleCount).toBe(count);
  }
});

test("float thresholds and missing fields stay bit for bit identical", () => {
  const rows = series(
    8,
    () => 0.14,
    (index) => {
      switch (index) {
        case 1:
          return 14 - 1e-11;
        case 2:
          return 14 - 2e-11;
        case 3:
          return Number.NaN;
        case 4:
          return 14;
        default:
          return 14 + index;
      }
    },
  );
  expect(batteryHistoricalEstimates(rows, 60, future)).toEqual(
    naiveEstimates(rows, 60, future),
  );
});

test("stable histories run in near linear time", () => {
  const rows = series(700, (index) => (index < 350 ? 0.15 : 0.16));
  const startSlow = performance.now();
  const slow = naiveEstimates(rows, 60, future);
  const slowMs = performance.now() - startSlow;
  const startFast = performance.now();
  const fast = batteryHistoricalEstimates(rows, 60, future);
  const fastMs = performance.now() - startFast;
  expect(fast).toEqual(slow);
  expect(fastMs).toBeLessThan(1_000);
  expect(fastMs).toBeLessThanOrEqual(slowMs + 50);
});
