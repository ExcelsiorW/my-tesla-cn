import { describe, expect, test } from "bun:test";
import {
  otaBounds,
  otaComparison,
  type OtaCharge,
  type OtaDrive,
  type OtaInput,
  type OtaParking,
} from "./ota-comparison";
const day = 86_400_000;
const center = new Date("2026-12-01T12:00:00Z");
const at = (n: number) => new Date(center.getTime() + n * day);
const update = { id: 1, version: "2026.1", startAt: at(0), endAt: at(0.1) };
const base: OtaInput = {
  update,
  previous: null,
  next: null,
  now: at(20),
  days: 14,
  drives: [],
  parking: [],
  charges: [],
};
const drive = (id: number, n: number, temp = 20): OtaDrive => ({
  id,
  startAt: at(n),
  endAt: at(n + 0.01),
  from: "a",
  to: "b",
  outsideC: temp,
  distanceKm: 10,
  energyKwh: 1.5,
});
const park = (n: number, full = true): OtaParking => ({
  start: at(n),
  end: at(n + 0.5),
  durationS: 43200,
  startLevel: 80,
  endLevel: 79,
  asleepS: full ? 40000 : 0,
  offlineS: full ? 3200 : 0,
  onlineS: 0,
});
const charge = (id: number, n: number): OtaCharge => ({
  id,
  startAt: at(n),
  endAt: at(n + 0.01),
  outsideC: 20,
  samples: Array.from({ length: 21 }, (_, i) => ({
    at: new Date(at(n).getTime() + i * 6000),
    level: 20 + i,
    kwh: i * 0.5,
  })),
});
describe("OTA comparisons", () => {
  test("clips each window at the adjacent installation", () => {
    const previous = { ...update, id: 2, startAt: at(-8), endAt: at(-7) };
    const next = { ...update, id: 3, startAt: at(4), endAt: at(4.1) };
    expect(otaBounds({ ...base, previous, next }).beforeStart).toEqual(at(-7));
    expect(otaBounds({ ...base, previous, next }).afterEnd).toEqual(at(4));
    expect(otaBounds({ ...base, previous, next }).daysAfter).toBe(3);
  });
  test("matches each metric independently, once per record, and requires complete sleep coverage", () => {
    const drives = [
      ...Array.from({ length: 5 }, (_, i) => drive(i, -6 + i)),
      ...Array.from({ length: 5 }, (_, i) => drive(i + 10, 1 + i)),
    ];
    const parking = [
      ...Array.from({ length: 5 }, (_, i) => park(-6 + i)),
      ...Array.from({ length: 5 }, (_, i) => park(1 + i, false)),
    ];
    const result = otaComparison({ ...base, drives, parking });
    expect(result.drive.pairs).toHaveLength(5);
    expect(result.drive.beforeValue).toBe(15);
    expect(new Set(result.drive.pairs.map((p) => p.after.id)).size).toBe(5);
    expect(result.drain.pairs).toHaveLength(5);
    expect(result.asleep.pairs).toHaveLength(0);
    expect(result.asleep.afterMissing).toBe(5);
  });
  test("rejects temperature mismatch, crossing records and incomplete charging intervals", () => {
    const drives = [
      drive(1, -2),
      drive(2, 1, 26),
      { ...drive(3, -0.01), endAt: at(0.2) },
    ];
    const charges = [
      charge(1, -1),
      { ...charge(2, 1), samples: charge(2, 1).samples.slice(0, 1) },
    ];
    const result = otaComparison({ ...base, drives, charges });
    expect(result.drive.pairs).toHaveLength(0);
    expect(result.drive.beforeCount).toBe(2);
    expect(result.drive.beforeBoundary).toBe(1);
    expect(result.charging.afterMissing).toBe(1);
    expect(result.charging.beforeValue).toBeNull();
  });

  test("keeps the closest free temperature matches before displacing a pair", () => {
    const result = otaComparison({
      ...base,
      drives: [
        drive(1, -2, 0),
        drive(2, -1, 3),
        drive(3, 1, 0),
        drive(4, 2, 7),
        drive(5, 3, -5),
      ],
    });
    expect(
      result.drive.pairs.map((p) => [p.before.outsideC, p.after.outsideC]),
    ).toEqual([
      [0, 0],
      [3, 7],
    ]);
  });
  test("optimizes temperature across all matches even when the windows are uneven", () => {
    const before = [drive(1, -2, 0), drive(2, -1, 5)];
    const closest = otaComparison({
      ...base,
      drives: [...before, drive(3, 1, 5)],
    });
    expect(closest.drive.pairs.map((p) => p.before.id)).toEqual([2]);
    const constrained = otaComparison({
      ...base,
      drives: [...before, drive(3, 1, 1), drive(4, 2, -5)],
    });
    expect(constrained.drive.pairs.map((p) => p.before.id)).toEqual([2, 1]);
    const reassigned = otaComparison({
      ...base,
      drives: [
        drive(1, -2, 3),
        drive(2, -1, 0),
        drive(3, 1, 2),
        drive(4, 2, 5),
      ],
    });
    expect(reassigned.drive.pairs.map((p) => p.before.id)).toEqual([2, 1]);
  });
  test("uses shared recorded charge endpoints and aggregate energy over time", () => {
    const charges = [
      ...Array.from({ length: 3 }, (_, i) => charge(i, -5 + i)),
      ...Array.from({ length: 3 }, (_, i) => charge(i + 10, 1 + i)),
    ];
    const result = otaComparison({ ...base, charges });
    expect(result.charging.pairs).toHaveLength(3);
    expect(result.charging.beforeValue).toBe(300);
    expect(result.charging.pairs[0]?.data).toMatchObject({ low: 20, high: 40 });
  });
});
