import { describe, expect, test } from "bun:test";
import {
  activityResponseAction,
  activitySource,
} from "./activity-island-state";

describe("activity response decisions", () => {
  test("ignores a delayed 401 from an older request before aborting anything", () => {
    expect(
      activityResponseAction({
        active: true,
        requestId: 1,
        latestRequestId: 2,
        status: 401,
        ok: false,
      }),
    ).toBe("ignore");
  });

  test("signs out for the current 401 and reads the current success", () => {
    expect(
      activityResponseAction({
        active: true,
        requestId: 2,
        latestRequestId: 2,
        status: 401,
        ok: false,
      }),
    ).toBe("signed-out");
    expect(
      activityResponseAction({
        active: true,
        requestId: 2,
        latestRequestId: 2,
        status: 200,
        ok: true,
      }),
    ).toBe("read");
  });

  test("clears on 204, skips other errors and ignores stopped effects", () => {
    expect(
      activityResponseAction({
        active: true,
        requestId: 1,
        latestRequestId: 1,
        status: 204,
        ok: true,
      }),
    ).toBe("empty");
    expect(
      activityResponseAction({
        active: true,
        requestId: 1,
        latestRequestId: 1,
        status: 500,
        ok: false,
      }),
    ).toBe("skip");
    expect(
      activityResponseAction({
        active: false,
        requestId: 1,
        latestRequestId: 1,
        status: 200,
        ok: true,
      }),
    ).toBe("ignore");
    expect(
      activityResponseAction({
        active: true,
        requestId: 1,
        latestRequestId: 2,
        status: 204,
        ok: true,
      }),
    ).toBe("ignore");
  });
});

test("clears immediately when MQTT is explicitly offline and rejects stale generations", () => {
  const driving = { kind: "driving" as const, gear: "D", speedKmh: 50 };
  const base = {
    carId: 1,
    generation: 0,
    initialGeneration: 0,
    initialActivity: driving,
    renderedAt: 1_000,
    polled: null,
    signedOut: false,
    mqttOffline: false,
  };
  expect(activitySource(base).activity).toEqual(driving);
  expect(
    activitySource({
      ...base,
      mqttOffline: true,
      polled: {
        carId: 1,
        generation: 0,
        activity: driving,
        renderedAt: 1_500,
      },
    }).activity,
  ).toBeNull();
  expect(
    activitySource({
      ...base,
      generation: 1,
      polled: {
        carId: 1,
        generation: 0,
        activity: driving,
        renderedAt: 1_500,
      },
    }).activity,
  ).toBeNull();
  expect(
    activitySource({
      ...base,
      generation: 2,
      polled: {
        carId: 1,
        generation: 2,
        activity: driving,
        renderedAt: 2_000,
      },
    }),
  ).toEqual({ activity: driving, renderedAt: 2_000 });
  expect(
    activitySource({
      ...base,
      generation: 2,
      polled: {
        carId: 2,
        generation: 2,
        activity: driving,
        renderedAt: 2_000,
      },
    }).activity,
  ).toBeNull();
  expect(activitySource({ ...base, signedOut: true }).activity).toBeNull();
  expect(
    activitySource({
      ...base,
      polled: {
        carId: 1,
        generation: 0,
        activity: driving,
        renderedAt: 1_500,
      },
    }),
  ).toEqual({ activity: driving, renderedAt: 1_500 });
});
