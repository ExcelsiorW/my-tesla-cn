import { expect, test } from "bun:test";
import {
  batteryHistoricalEstimates,
  type BatteryHistoryReading,
} from "./battery-history";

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
