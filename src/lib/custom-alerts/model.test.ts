import { describe, expect, test } from "bun:test";
import type { ParkingObservation } from "../parking-analysis";
import { parkingAnalysis } from "../parking-analysis";
import {
  commuteMatches,
  parkingMatches,
  parseRule,
  quietNow,
  ruleEnabledAt,
  type AlertRule,
  type CommuteEnergy,
} from "./model";

const rule: AlertRule = {
  id: "rule",
  carId: 1,
  kind: "parking",
  enabled: true,
  enabledAt: "2026-01-01T00:00:00.000Z",
  deviceIds: ["phone"],
  quietStart: "22:00",
  quietEnd: "07:00",
  cooldownMinutes: 60,
  parkingMode: "threshold",
  parkingHours: 12,
  parkingLoss: 3,
};
const now = new Date("2026-12-31T00:00:00Z");
function parking(day: number, loss: number, hours = 24): ParkingObservation {
  const start = new Date(now.getTime() - day * 86_400_000);
  return {
    start,
    end: new Date(start.getTime() + hours * 3_600_000),
    durationS: hours * 3600,
    startLevel: 80,
    endLevel: 80 - loss,
    asleepS: 0,
    offlineS: 0,
    onlineS: 0,
  };
}

describe("custom alert rules", () => {
  test("validates targets, quiet hours and numeric ranges", () => {
    expect(parseRule(rule, 1, "new")?.enabled).toBe(true);
    expect(parseRule({ ...rule, deviceIds: [] }, 1, "new")).toBeNull();
    expect(parseRule({ ...rule, quietEnd: null }, 1, "new")).toBeNull();
    expect(parseRule({ ...rule, parkingHours: -1 }, 1, "new")).toBeNull();
    expect(parseRule({ ...rule, parkingLoss: NaN }, 1, "new")).toBeNull();
  });
  test("changing the matching condition starts a new observation window", () => {
    const changed = new Date("2026-12-31T12:00:00Z");
    expect(ruleEnabledAt(rule, { ...rule, parkingLoss: 4 }, changed)).toBe(
      changed.toISOString(),
    );
    expect(ruleEnabledAt(rule, { ...rule, kind: "commute" }, changed)).toBe(
      changed.toISOString(),
    );
    expect(ruleEnabledAt(rule, { ...rule, quietEnd: "08:00" }, changed)).toBe(
      rule.enabledAt,
    );
    expect(
      ruleEnabledAt(rule, { ...rule, enabled: false }, changed),
    ).toBeNull();
  });
  test("quiet hours cross midnight in the account time zone", () => {
    expect(
      quietNow(rule, new Date("2026-12-30T15:00:00Z"), "Asia/Shanghai"),
    ).toBe(true);
    expect(
      quietNow(rule, new Date("2026-12-30T23:00:00Z"), "Asia/Shanghai"),
    ).toBe(false);
  });
  test("threshold reports repeated observations of one stop with the same key", () => {
    const row = parking(2, 4, 12);
    const updated = {
      ...row,
      end: new Date(row.start.getTime() + 14 * 3_600_000),
      durationS: 14 * 3600,
    };
    const first = parkingMatches(rule, [row], now, "UTC").events[0];
    const second = parkingMatches(rule, [updated], now, "UTC").events[0];
    expect(first?.key).toBe(second?.key);
  });
  test("historical detection agrees with the briefing and reports latest sufficiency", () => {
    const rows = [
      parking(8, 1),
      parking(7, 1),
      parking(6, 1),
      parking(5, 1),
      parking(4, 1),
      parking(2, 5),
    ];
    const historical = { ...rule, parkingMode: "historical" as const };
    const matches = parkingMatches(historical, rows, now, "UTC");
    expect(matches.insufficient).toBe(false);
    expect(matches.events).toHaveLength(1);
    expect(parkingAnalysis(rows, { now }).flagged[0]?.start.toISOString()).toBe(
      rows[5].start.toISOString(),
    );
    expect(
      parkingMatches(historical, rows.slice(-2), now, "UTC").insufficient,
    ).toBe(true);
  });
  test("commute baseline excludes the three tested trips and remains direction-specific", () => {
    const rows: CommuteEnergy[] = Array.from({ length: 13 }, (_, index) => ({
      id: index + 1,
      start: new Date(now.getTime() - (20 - index) * 86_400_000),
      end: new Date(now.getTime() - (20 - index) * 86_400_000 + 1_000),
      direction: "outbound",
      kwh: index < 10 ? 4 : 6,
    }));
    expect(commuteMatches(rows.slice(1), now, "UTC")).toHaveLength(0);
    expect(
      commuteMatches(rows, now, "UTC").map((event) => event.driveId),
    ).toEqual([13]);
    expect(
      commuteMatches(
        rows.map((row, index) =>
          index === 11 ? { ...row, direction: "return" as const } : row,
        ),
        now,
        "UTC",
      ),
    ).toHaveLength(0);
  });
});
