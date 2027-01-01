import { describe, expect, test } from "bun:test";
import { parkingAnalysis, type ParkingObservation } from "./parking-analysis";

const now = new Date("2027-01-01T00:00:00Z");

function period(
  daysAgo: number,
  levelLost = 1,
  hours = 24,
): ParkingObservation {
  const end = new Date(now.getTime() - daysAgo * 86_400_000);
  const start = new Date(end.getTime() - hours * 3_600_000);
  return {
    start,
    end,
    durationS: hours * 3600,
    startLevel: 80,
    endLevel: 80 - levelLost,
    asleepS: hours * 1800,
    offlineS: hours * 900,
    onlineS: hours * 450,
  };
}

describe("parkingAnalysis", () => {
  test("compares the newest session with earlier sessions and flags unusual long stops", () => {
    const rows = [
      period(1, 5),
      ...Array.from({ length: 5 }, (_, i) => period(i + 2)),
    ];
    const eventAt = rows[0].start.getTime() + 1000;
    const result = parkingAnalysis(rows, {
      now,
      sentryEvents: [
        { kind: "sentry", value: true, at: eventAt },
        { kind: "locked", value: false, at: eventAt },
        { kind: "sentry", value: false, at: now.getTime() },
      ],
    });
    expect(result.status).toBe("ready");
    expect(result.sampleCount).toBe(5);
    expect(result.baselineLevelPerDay).toBe(1);
    expect(result.latest?.levelLost).toBe(5);
    expect(result.latest?.levelPerDay).toBe(5);
    expect(result.latest?.comparisonLevelPerDay).toBe(1);
    expect(result.latest?.asleepS).toBe(43_200);
    expect(result.latest?.offlineS).toBe(21_600);
    expect(result.latest?.onlineS).toBe(10_800);
    expect(result.latest?.unknownS).toBe(10_800);
    expect(result.latest?.sentryEvents).toEqual([
      { at: new Date(eventAt), value: true },
    ]);
    expect(result.flagged.map((row) => row.end)).toEqual([rows[0].end]);
  });

  test("does not label a session abnormal without an independent baseline", () => {
    const result = parkingAnalysis([period(1, 8), period(2, 1)], { now });
    expect(result.status).toBe("insufficient-history");
    expect(result.baselineLevelPerDay).toBeNull();
    expect(result.flagged).toEqual([]);
    expect(result.latest?.levelLost).toBe(8);
  });

  test("does not treat missing or overlapping state records as sleep", () => {
    const invalid = { ...period(1), asleepS: 100_000, offlineS: 100_000 };
    const result = parkingAnalysis([invalid], { now });
    expect(result.latest).toMatchObject({
      asleepS: 0,
      offlineS: 0,
      onlineS: 0,
      unknownS: 86_400,
    });
  });

  test("keeps a level gain as an observation, without treating it as drain", () => {
    const result = parkingAnalysis(
      [
        { ...period(1), endLevel: 82 },
        ...Array.from({ length: 5 }, (_, i) => period(i + 2)),
      ],
      { now },
    );
    expect(result.latest?.levelLost).toBe(-2);
    expect(result.baselineLevelPerDay).toBe(1);
    expect(result.flagged).toEqual([]);
  });

  test("rejects invalid measurements and observations outside the history", () => {
    const good = period(1);
    const result = parkingAnalysis(
      [
        good,
        { ...period(2), endLevel: 90 },
        { ...period(3), startLevel: Number.NaN },
        { ...period(4), durationS: 1 },
        period(100),
        period(-1),
      ],
      { now },
    );
    expect(result.latest?.end).toEqual(good.end);
    expect(result.sampleCount).toBe(0);
  });

  test("does not flag one-percent rounding noise or short sessions", () => {
    const rows = [
      period(1, 1, 6),
      ...Array.from({ length: 6 }, (_, i) => period(i + 2, 0)),
    ];
    expect(parkingAnalysis(rows, { now }).flagged).toEqual([]);
  });
});
