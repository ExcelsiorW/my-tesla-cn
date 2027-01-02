import { describe, expect, jest, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  chargeRefreshInterval,
  liveFallbackMinMs,
  liveRefreshEnabled,
  liveRefreshInterval,
  liveRefreshRolloverDelay,
  refreshInterval,
  startLiveRefresh,
  timelineRefreshSchedule,
} from "./live-refresh-policy";

describe("liveRefreshInterval", () => {
  test("disables timers when refresh is off or invalid", () => {
    expect(liveRefreshInterval(0, "disconnected")).toBeNull();
    expect(liveRefreshInterval(-1, "sse-only")).toBeNull();
    expect(liveRefreshInterval(0, "idle")).toBeNull();
    expect(liveRefreshInterval(30_000, "mqtt-live")).toBe(liveFallbackMinMs);
  });

  test("treats pages without a stream as non-live without mistaking them for offline", () => {
    expect(liveRefreshInterval(30_000, "idle")).toBe(30_000);
    expect(liveRefreshInterval(0, "idle")).toBeNull();
    expect(refreshInterval("off")).toBeNull();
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

function timerEnvironment(visible = true) {
  let visibleNow = visible;
  let intervalCallback: (() => void) | null = null;
  let visibilityCallback: (() => void) | null = null;
  const periods: number[] = [];
  const refresh = jest.fn();
  let cleared = 0;
  const env = {
    isVisible: () => visibleNow,
    setInterval: (callback: () => void, ms: number) => {
      intervalCallback = callback;
      periods.push(ms);
      return { ms };
    },
    clearInterval: () => {
      intervalCallback = null;
      cleared += 1;
    },
    addVisibilityListener: (callback: () => void) => {
      visibilityCallback = callback;
    },
    removeVisibilityListener: () => {
      visibilityCallback = null;
    },
    refresh,
  };
  return {
    env,
    periods,
    refresh,
    setVisible: (value: boolean) => {
      visibleNow = value;
    },
    tick: () => intervalCallback?.(),
    show: () => visibilityCallback?.(),
    hasInterval: () => intervalCallback !== null,
    hasVisibility: () => visibilityCallback !== null,
    cleared: () => cleared,
  };
}

describe("startLiveRefresh", () => {
  test("schedules nothing when refresh is off across two periods", () => {
    const off = timerEnvironment();
    const stop = startLiveRefresh(0, "idle", off.env);
    expect(off.hasInterval()).toBe(false);
    expect(off.hasVisibility()).toBe(false);
    off.tick();
    off.show();
    off.tick();
    expect(off.refresh).not.toHaveBeenCalled();
    stop();
    expect(off.cleared()).toBe(0);
  });

  test("runs two visible refresh cycles, syncs on visibility and cleans up", () => {
    const sse = timerEnvironment();
    const stop = startLiveRefresh(30_000, "sse-only", sse.env);
    expect(sse.periods).toEqual([30_000]);
    expect(sse.hasVisibility()).toBe(true);
    sse.tick();
    sse.tick();
    expect(sse.refresh).toHaveBeenCalledTimes(2);
    sse.setVisible(false);
    sse.tick();
    sse.show();
    expect(sse.refresh).toHaveBeenCalledTimes(2);
    sse.setVisible(true);
    sse.show();
    expect(sse.refresh).toHaveBeenCalledTimes(3);
    stop();
    expect(sse.cleared()).toBe(1);
    expect(sse.hasVisibility()).toBe(false);
  });

  test("backs off while MQTT is live and drops the backoff when the status changes", () => {
    const live = timerEnvironment();
    const stopLive = startLiveRefresh(30_000, "mqtt-live", live.env);
    expect(live.periods).toEqual([120_000]);
    stopLive();
    const sse = timerEnvironment();
    const stopSse = startLiveRefresh(30_000, "sse-only", sse.env);
    expect(sse.periods).toEqual([30_000]);
    stopSse();
  });

  test("mounts timed page refresh only on live pages, not on static pages", () => {
    for (const page of [
      "src/app/cars/[carId]/page.tsx",
      "src/app/cars/[carId]/charging/[chargeId]/page.tsx",
      "src/app/cars/[carId]/timeline/page.tsx",
    ]) {
      expect(readFileSync(page, "utf8")).toContain("LiveRefresh");
    }
    for (const page of [
      "src/app/cars/[carId]/layout.tsx",
      "src/app/cars/[carId]/battery/page.tsx",
      "src/app/cars/[carId]/stats/page.tsx",
      "src/app/cars/[carId]/places/page.tsx",
      "src/app/cars/[carId]/drives/page.tsx",
      "src/app/cars/[carId]/settings/page.tsx",
    ]) {
      expect(readFileSync(page, "utf8")).not.toContain("LiveRefresh");
    }
  });
});
