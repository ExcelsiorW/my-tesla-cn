import { describe, expect, test } from "bun:test";
import type { LiveValues } from "../live/topics";
import { liveView } from "../live/view";
import {
  checkAlerts,
  isCarEventId,
  settleMs,
  unlockedAlertMs,
  watchStep,
  type CarWatch,
} from "./events";

const parked: LiveValues = {
  locked: "true",
  is_user_present: "false",
  shift_state: "P",
  charging_state: "Disconnected",
  charge_limit_soc: "80",
  update_available: "false",
  tpms_soft_warning_fl: "false",
};

function settledWatch(values: LiveValues, now = 0): CarWatch {
  return watchStep("Rika", null, liveView(values), now - settleMs).watch;
}

function alertsFor(before: LiveValues, after: LiveValues) {
  return watchStep("Rika", settledWatch(before), liveView(after), 0).alerts;
}

describe("checkAlerts", () => {
  const unlocked = { ...parked, locked: "false" };

  test("ignores a cached unlocked car offline and in a pending check", () => {
    const broker = new AbortController();
    const feed = { connection: broker.signal, values: unlocked, stamps: {} };
    const first = checkAlerts(1, undefined, feed, 0)!;
    broker.abort();
    expect(checkAlerts(1, first.watch, feed, unlockedAlertMs)).toBeNull();
    expect(
      checkAlerts(
        1,
        first.watch,
        { ...feed, connection: null },
        unlockedAlertMs,
      ),
    ).toBeNull();
  });

  test("a reconnect between ticks starts a new baseline and a full unlock timer", () => {
    const feed = {
      connection: new AbortController().signal,
      values: unlocked,
      stamps: {},
    };
    const first = checkAlerts(1, undefined, feed, 0)!;
    const reconnected = {
      connection: new AbortController().signal,
      values: {
        ...unlocked,
        charging_state: "Charging",
        tpms_soft_warning_fl: "true",
      },
      stamps: {},
    };
    const fresh = checkAlerts(1, first.watch, reconnected, unlockedAlertMs)!;
    expect(fresh.alerts).toMatchObject([]);
    expect(fresh.watch.unlockedSince).toBe(unlockedAlertMs);
    expect(
      checkAlerts(1, fresh.watch, reconnected, 2 * unlockedAlertMs - 1)?.alerts,
    ).toMatchObject([]);
    expect(
      checkAlerts(1, fresh.watch, reconnected, 2 * unlockedAlertMs)?.alerts,
    ).toMatchObject([
      {
        event: "left-unlocked",
        body: "Car 1 has been unlocked for 10 minutes.",
      },
    ]);
  });

  test("waits for the new connection to receive the lock value", () => {
    const feed = {
      connection: new AbortController().signal,
      values: {},
      stamps: {},
    };
    expect(checkAlerts(1, undefined, feed, 0)).toBeNull();
    const partial = { ...feed, values: { display_name: "Rika" } };
    const first = checkAlerts(1, undefined, partial, 0)!;
    expect(first.watch.unlockedSince).toBeNull();
    expect(
      checkAlerts(1, first.watch, partial, unlockedAlertMs)?.alerts,
    ).toMatchObject([]);
    const fresh = checkAlerts(
      1,
      first.watch,
      { ...feed, values: unlocked },
      unlockedAlertMs,
    );
    expect(fresh?.watch.unlockedSince).toBe(unlockedAlertMs);
  });
});

describe("watchStep", () => {
  test("keeps the first view as the baseline", () => {
    const { alerts, watch } = watchStep(
      "Rika",
      null,
      liveView({ ...parked, charging_state: "Charging" }),
      1_000,
    );
    expect(alerts).toMatchObject([]);
    expect(watch.firstSeen).toBe(1_000);
  });

  test("stays quiet while the retained values arrive", () => {
    const first = watchStep("Rika", null, liveView({}), 0).watch;
    const { alerts } = watchStep(
      "Rika",
      first,
      liveView({ ...parked, charging_state: "Charging" }),
      settleMs - 1,
    );
    expect(alerts).toMatchObject([]);
  });

  test("names the start, the end, and a stop of a charge", () => {
    const charging = { ...parked, charging_state: "Charging" };
    expect(
      alertsFor({ ...parked, charging_state: "Stopped" }, charging),
    ).toMatchObject([
      { event: "charging-started", body: "Rika charges to 80%." },
    ]);
    expect(
      alertsFor(charging, { ...parked, charging_state: "Complete" }),
    ).toMatchObject([
      { event: "charging-complete", body: "Rika reached 80%." },
    ]);
    expect(
      alertsFor(charging, { ...parked, charging_state: "NoPower" }),
    ).toMatchObject([
      {
        event: "charging-stopped",
        body: "Rika stopped charging before 80%.",
      },
    ]);
  });

  test("ignores a charge state that first appears", () => {
    expect(
      alertsFor(
        { ...parked, charging_state: "" },
        { ...parked, charging_state: "Charging" },
      ),
    ).toMatchObject([]);
  });

  test("names a new software update and a new tire warning", () => {
    expect(
      alertsFor(parked, {
        ...parked,
        update_available: "true",
        update_version: "2026.38.4",
        tpms_soft_warning_fl: "true",
      }),
    ).toMatchObject([
      { event: "update-available", body: "Rika can install 2026.38.4." },
      { event: "tire-warning", body: "Rika warns about the front left tire." },
    ]);
  });

  test("sends one alert for a car left unlocked", () => {
    const unlocked = liveView({ ...parked, locked: "false" });
    let watch = watchStep("Rika", settledWatch(parked), unlocked, 0).watch;
    expect(watch.unlockedSince).toBe(0);
    const early = watchStep("Rika", watch, unlocked, unlockedAlertMs - 1);
    expect(early.alerts).toMatchObject([]);
    const late = watchStep("Rika", early.watch, unlocked, unlockedAlertMs);
    expect(late.alerts).toMatchObject([
      {
        event: "left-unlocked",
        body: "Rika has been unlocked for 10 minutes.",
      },
    ]);
    watch = late.watch;
    expect(
      watchStep("Rika", watch, unlocked, unlockedAlertMs * 2).alerts,
    ).toMatchObject([]);
    const locked = watchStep("Rika", watch, liveView(parked), unlockedAlertMs);
    expect(locked.watch).toMatchObject({
      unlockedSince: null,
      unlockedSent: false,
    });
  });

  test("does not count an unlocked car with someone inside", () => {
    const inside = liveView({
      ...parked,
      locked: "false",
      is_user_present: "true",
    });
    const { watch } = watchStep("Rika", settledWatch(parked), inside, 0);
    expect(watch.unlockedSince).toBeNull();
  });
});

describe("isCarEventId", () => {
  test("accepts only the listed events", () => {
    expect(isCarEventId("charging-complete")).toBe(true);
    expect(isCarEventId("sentry")).toBe(false);
    expect(isCarEventId(3)).toBe(false);
  });
});

test("new alerts retain their template and private name separately", () => {
  const before = {
    ...parked,
    display_name: "Battery",
    charging_state: "Stopped",
  };
  const after = { ...before, charging_state: "Charging" };
  const event = watchStep("Battery", settledWatch(before), liveView(after), 0)
    .alerts[0];
  expect(event?.body).toBe("Battery charges to 80%.");
  expect(event?.message).toEqual({
    key: "{0} charges to {1}.",
    values: ["Battery", "80%"],
    translate: [1],
  });
});
