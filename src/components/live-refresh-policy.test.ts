import { describe, expect, test } from "bun:test";
import {
  chargeRefreshInterval,
  liveFallbackMinMs,
  liveRefreshEnabled,
  liveRefreshInterval,
  liveRefreshRolloverDelay,
  refreshInterval,
  timelineRefreshSchedule,
} from "./live-refresh-policy";

describe("liveRefreshInterval", () => {
  test("disables timers when refresh is off or invalid", () => {
    expect(liveRefreshInterval(0, "disconnected")).toBeNull();
    expect(liveRefreshInterval(-1, "sse-only")).toBeNull();
    expect(liveRefreshInterval(30_000, "mqtt-live")).toBe(liveFallbackMinMs);
  });

  test("uses the configured interval without an MQTT feed", () => {
    expect(liveRefreshInterval(30_000, "disconnected")).toBe(30_000);
    expect(liveRefreshInterval(30_000, "sse-only")).toBe(30_000);
    expect(liveRefreshInterval(15_000, "sse-only")).toBe(15_000);
  });

  test("backs off while MQTT is live with a floor of two minutes", () => {
    expect(liveRefreshInterval(15_000, "mqtt-live")).toBe(120_000);
    expect(liveRefreshInterval(30_000, "mqtt-live")).toBe(120_000);
    expect(liveRefreshInterval(60_000, "mqtt-live")).toBe(240_000);
    expect(liveRefreshInterval(300_000, "mqtt-live")).toBe(1_200_000);
  });
});

describe("refreshInterval", () => {
  test("maps preference values to milliseconds or off", () => {
    expect(refreshInterval("off")).toBeNull();
    expect(refreshInterval("15")).toBe(15_000);
    expect(refreshInterval("30")).toBe(30_000);
    expect(refreshInterval("60")).toBe(60_000);
    expect(refreshInterval("300")).toBe(300_000);
    expect(refreshInterval("bad")).toBeNull();
  });
});

describe("chargeRefreshInterval", () => {
  test("polls only while a charge is in progress", () => {
    expect(chargeRefreshInterval(true, "30")).toBe(30_000);
    expect(chargeRefreshInterval(false, "30")).toBeNull();
    expect(chargeRefreshInterval(true, "off")).toBeNull();
  });
});

describe("timelineRefreshSchedule", () => {
  const today = "2027-01-02";
  const rolloverAt = 1_800_000_000_000;

  test("schedules the current day with a rollover", () => {
    expect(timelineRefreshSchedule(today, today, "30", rolloverAt)).toEqual({
      intervalMs: 30_000,
      rolloverAt,
    });
  });

  test("does not poll a fixed past day", () => {
    expect(
      timelineRefreshSchedule("2027-01-01", today, "30", rolloverAt),
    ).toBeNull();
  });

  test("respects the off preference", () => {
    expect(timelineRefreshSchedule(today, today, "off", rolloverAt)).toBeNull();
  });
});

describe("liveRefreshRolloverDelay", () => {
  test("waits until the next day boundary", () => {
    expect(liveRefreshRolloverDelay(1_000, 400)).toBe(600);
    expect(liveRefreshRolloverDelay(1_000, 1_000)).toBeNull();
    expect(liveRefreshRolloverDelay(1_000, 2_000)).toBeNull();
    expect(liveRefreshRolloverDelay(null, 0)).toBeNull();
  });
});

describe("liveRefreshEnabled", () => {
  test("requires a positive interval", () => {
    expect(liveRefreshEnabled(30_000)).toBe(true);
    expect(liveRefreshEnabled(0)).toBe(false);
    expect(liveRefreshEnabled(null)).toBe(false);
  });
});
