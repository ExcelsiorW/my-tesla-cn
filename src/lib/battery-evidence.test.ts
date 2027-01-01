import { describe, expect, test } from "bun:test";
import type { BatteryCapacityPoint } from "./battery-capacity-sql";
import { batteryEvidence } from "./battery-evidence";

const now = new Date("2027-01-01T00:00:00Z");
function sample(
  daysAgo: number,
  kwh: number,
  odometerKm: number | null,
  limited = false,
): BatteryCapacityPoint {
  return {
    at: new Date(now.getTime() - daysAgo * 86_400_000),
    kwh,
    odometerKm,
    usableLevel: 80,
    limited,
    rangeKm: 400,
  };
}

describe("battery evidence", () => {
  test("reuses the estimate through each date and applies recent weights once", () => {
    const points = [
      sample(200, 60, 0),
      sample(150, 59, 3000),
      sample(100, 58, 6000),
      sample(50, 57, 9000, true),
      sample(0, 56, 12000),
    ];
    const result = batteryEvidence(points, 60, now);
    expect(result.samples.map((row) => row.weight)).toEqual([
      80, 160, 240, 160, 400,
    ]);
    expect(result.coverage).toBe("adequate");
    expect(result.comparison?.at).toEqual(points[2]!.at);
    expect(result.history[2]!.estimate.healthPercent).toBe((100 * 59) / 60);
    expect(result.perTenThousandKm).not.toBeNull();
  });
  test("does not compare a provisional reference or mileage with gaps and rollback", () => {
    const points = [
      sample(200, 60, 0),
      sample(150, 59, null),
      sample(100, 58, 11000),
      sample(1, 57, 10000),
    ];
    const result = batteryEvidence(points, null, now);
    expect(result.comparison).toBeNull();
    expect(result.perTenThousandKm).toBeNull();
    expect(result.coverage).toBe("limited");
  });
  test("tolerates numerical roundoff without comparing different baselines", () => {
    const points = Array.from({ length: 11 }, (_, i) =>
      sample(i === 10 ? 1 : 150 - i, 60, i * 1100),
    );
    const history = batteryEvidence(points, null, now).history;
    const past = history[9]!.estimate;
    past.referenceKwh += 1e-14;
    expect(
      batteryEvidence(points, null, now, history).comparison,
    ).not.toBeNull();
    past.referenceKwh += 0.001;
    expect(batteryEvidence(points, null, now, history).comparison).toBeNull();
  });
  test("ignores future samples and reports insufficient coverage", () => {
    const result = batteryEvidence(
      [sample(1, 60, 0), sample(-1, 59, 1)],
      60,
      now,
    );
    expect(result.samples).toHaveLength(1);
    expect(result.coverage).toBe("insufficient");
    expect(result.current?.healthPercent).toBeNull();
  });
  test("keeps full historical sample counts and peaks beyond the recent window", () => {
    const points = Array.from({ length: 20 }, (_, index) =>
      sample(200 - index, index === 10 ? 70 : 60, index * 1000),
    );
    const last = batteryEvidence(points, 60, now).history.at(-1)!.estimate;
    expect(last.sampleCount).toBe(20);
    expect(last.bestKwh).toBe(70);
  });
});
