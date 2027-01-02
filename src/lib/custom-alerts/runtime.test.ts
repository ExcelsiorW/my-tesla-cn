import { describe, expect, mock, spyOn, test } from "bun:test";
import type { CustomAlertDeps } from "./runtime";

mock.module("server-only", () => ({}));

const {
  createCustomAlertLoop,
  errorSummary,
  ruleCheckDue,
  ruleCheckIntervalMs,
} = await import("./runtime");

function alertRule(
  id: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    userId: "u1",
    carId: 1,
    kind: "parking",
    enabled: true,
    enabledAt: "2026-04-01T00:00:00.000Z",
    deviceIds: ["dev-1"],
    quietStart: null,
    quietEnd: null,
    cooldownMinutes: 0,
    parkingMode: "threshold",
    parkingHours: 6,
    parkingLoss: 1,
    ...overrides,
  };
}

function session(id: string) {
  return {
    id,
    status: "active",
    kind: "device",
    platform: "ios",
  };
}

function device(id: string) {
  return {
    sessionId: id,
    custom: true,
    token: `token-${id}`,
    platform: "ios",
    language: "en",
  };
}

function fixture(
  overrides: {
    rules?: Record<string, unknown>[];
    devices?: Record<string, unknown>[];
    sessions?: Record<string, unknown>[];
  } = {},
) {
  const sessions = overrides.sessions ?? [];
  const active = new Set(sessions.map((entry) => String(entry.id)));
  const state = {
    now: new Date("2026-05-01T12:00:00Z"),
    store: {
      version: 1 as const,
      rules: overrides.rules ?? [],
      disconnectedAt: null as number | null,
      history: [] as Record<string, unknown>[],
    },
    devices: overrides.devices ?? [],
    sessions,
    active,
    parkingQueries: 0,
    commuteQueries: 0,
    parkingError: null as Error | null,
    prefsCalls: 0,
    sessionsCalls: 0,
    readStoreCalls: 0,
    readStoreGate: null as Promise<void> | null,
    deliverQueries: [] as number[],
    delivered: [] as unknown[],
    feedListeners: [] as ((carId: number) => void)[],
    batteryListeners: [] as unknown[],
    scheduled: [] as (() => void)[],
  };

  const parkingEvent = (rule: Record<string, unknown>) => ({
    key: `parking:${String(rule.id)}`,
    kind: "parking",
    occurredAt: "2026-05-01T00:00:00.000Z",
    detectedAt: state.now.toISOString(),
    detail: "",
    day: "2026-05-01",
    driveId: null,
  });

  async function historicalEvents(
    rule: Record<string, unknown>,
    userId: string,
    now: Date,
    timeZone: string,
    replay = false,
    cache?: {
      parking: (
        carId: number,
        lookbackDays: number,
        now: Date,
      ) => Promise<unknown>;
      commute: (
        userId: string,
        carId: number,
        timeZone: string,
        now: Date,
      ) => Promise<unknown>;
    },
  ) {
    if (rule.kind === "parking") {
      if (cache)
        await cache.parking(Number(rule.carId), replay ? 120 : 90, now);
      else {
        state.parkingQueries += 1;
        if (state.parkingError) throw state.parkingError;
      }
      const event = parkingEvent(rule);
      return {
        events: [event],
        active: [event],
        completed: [],
        insufficient: false,
        sampleCount: 1,
      };
    }
    if (rule.kind === "commute") {
      if (cache) await cache.commute(userId, Number(rule.carId), timeZone, now);
      else state.commuteQueries += 1;
      return {
        events: [],
        active: [],
        completed: [],
        insufficient: false,
        sampleCount: 0,
      };
    }
    return {
      events: [],
      active: [],
      completed: [],
      insufficient: false,
      sampleCount: 0,
    };
  }

  const deps: CustomAlertDeps = {
    now: () => state.now,
    readStore: async () => {
      state.readStoreCalls += 1;
      if (state.readStoreGate) await state.readStoreGate;
      return state.store as never;
    },
    changeStore: async (change) => {
      change(state.store as never);
    },
    readDevices: async () => state.devices as never,
    readUserPreferences: async () => {
      state.prefsCalls += 1;
      return {};
    },
    authStore: (() => ({
      userById: () => ({
        id: "u1",
        email: "driver@example.com",
        name: "Driver",
      }),
      listSessions: () => {
        state.sessionsCalls += 1;
        return state.sessions;
      },
      sessionActive: (id: string) => state.active.has(id),
    })) as never,
    pushEnabled: () => true,
    deliver: async (messages, _devices, _connection, onAccepted) => {
      state.deliverQueries.push(state.parkingQueries + state.commuteQueries);
      state.delivered.push({ messages });
      onAccepted?.(messages[0]!);
      return true;
    },
    mqttConnectionStatus: async () => ({ disconnectedAt: null }),
    mqttValues: async () => null,
    watchFeed: ((listener: (carId: number) => void) => {
      state.feedListeners.push(listener);
    }) as never,
    watchBattery: ((listener: unknown) => {
      state.batteryListeners.push(listener);
    }) as never,
    historicalEvents: historicalEvents as never,
    createHistoricalCache: (() => {
      const parking = new Map<string, Promise<unknown>>();
      const commute = new Map<string, Promise<unknown>>();
      return {
        parking(carId: number, lookbackDays: number, now: Date) {
          const key = `${carId}:${lookbackDays}:${now.getTime()}`;
          let result = parking.get(key);
          if (!result) {
            state.parkingQueries += 1;
            if (state.parkingError) {
              result = Promise.reject(state.parkingError);
              result.catch(() => undefined);
            } else {
              result = Promise.resolve([]);
            }
            parking.set(key, result);
          }
          return result;
        },
        commute(userId: string, carId: number, timeZone: string, now: Date) {
          const key = `${userId}:${carId}:${timeZone}:${now.getTime()}`;
          let result = commute.get(key);
          if (!result) {
            state.commuteQueries += 1;
            result = Promise.resolve([]);
            commute.set(key, result);
          }
          return result;
        },
      };
    }) as never,
    nativeChargeCovered: () => false,
    readTimeZone: () => "UTC",
    setInterval: ((handler: () => void) => {
      state.scheduled.push(handler);
      return { unref: () => {} };
    }) as never,
  };

  return { state, deps };
}

describe("ruleCheckDue", () => {
  const rule = alertRule("p1") as never;
  const signature = JSON.stringify(rule);
  const base = { signature, lastStartedAt: 0, failed: false };

  test("runs on the first sight, on a change, pending events, dirty MQTT and retries", () => {
    expect(
      ruleCheckDue(undefined, rule, {
        nowMs: 0,
        pending: false,
        dirty: false,
      }),
    ).toBe(true);
    expect(
      ruleCheckDue({ ...base, signature: "other" }, rule, {
        nowMs: 1,
        pending: false,
        dirty: false,
      }),
    ).toBe(true);
    expect(
      ruleCheckDue(base, rule, { nowMs: 0, pending: true, dirty: false }),
    ).toBe(true);
    expect(
      ruleCheckDue(base, rule, { nowMs: 0, pending: false, dirty: true }),
    ).toBe(true);
    expect(
      ruleCheckDue({ ...base, failed: true }, rule, {
        nowMs: 0,
        pending: false,
        dirty: false,
      }),
    ).toBe(true);
  });

  test("throttles parking, commute and realtime rules", () => {
    expect(ruleCheckIntervalMs("parking")).toBe(120_000);
    expect(ruleCheckIntervalMs("commute")).toBe(300_000);
    expect(ruleCheckIntervalMs("charging")).toBe(60_000);
    expect(ruleCheckIntervalMs("connection")).toBe(60_000);
    expect(
      ruleCheckDue(base, rule, {
        nowMs: 119_999,
        pending: false,
        dirty: false,
      }),
    ).toBe(false);
    expect(
      ruleCheckDue(base, rule, {
        nowMs: 120_000,
        pending: false,
        dirty: false,
      }),
    ).toBe(true);
    const commute = alertRule("c1", { kind: "commute" }) as never;
    expect(
      ruleCheckDue(
        { ...base, signature: JSON.stringify(commute), lastStartedAt: 0 },
        commute,
        { nowMs: 299_999, pending: false, dirty: false },
      ),
    ).toBe(false);
    expect(
      ruleCheckDue(
        { ...base, signature: JSON.stringify(commute), lastStartedAt: 0 },
        commute,
        { nowMs: 300_000, pending: false, dirty: false },
      ),
    ).toBe(true);
    const charging = alertRule("r1", { kind: "charging" }) as never;
    expect(
      ruleCheckDue(
        { ...base, signature: JSON.stringify(charging), lastStartedAt: 0 },
        charging,
        { nowMs: 59_999, pending: false, dirty: false },
      ),
    ).toBe(false);
    expect(
      ruleCheckDue(
        { ...base, signature: JSON.stringify(charging), lastStartedAt: 0 },
        charging,
        { nowMs: 60_000, pending: false, dirty: false },
      ),
    ).toBe(true);
  });

  test("formats safe error summaries", () => {
    expect(errorSummary(new Error("secret address 41.0082"))).toBe("Error");
    expect(
      errorSummary(
        Object.assign(new Error("token=secret"), { name: "DatabaseError" }),
      ),
    ).toBe("DatabaseError");
    expect(
      errorSummary(Object.assign(new Error("secret"), { code: "28P01" })),
    ).toBe("Error (28P01)");
    expect(errorSummary("secret")).toBe("Unknown error");
  });
});

describe("custom alert runtime", () => {
  test("shares car queries, zone and devices within a tick and rechecks freshly before delivery", async () => {
    const rules = [
      alertRule("p1", { deviceIds: ["dev-1"] }),
      alertRule("p2", { deviceIds: ["dev-2"] }),
      alertRule("p3", { deviceIds: ["dev-3"] }),
    ];
    const sessions = ["dev-1", "dev-2", "dev-3"].map(session);
    const devices = ["dev-1", "dev-2", "dev-3"].map(device);
    const { state, deps } = fixture({ rules, devices, sessions });
    const loop = createCustomAlertLoop(deps);
    await loop.run();
    expect(state.parkingQueries).toBe(4);
    expect(state.deliverQueries).toEqual([2, 3, 4]);
    expect(state.delivered).toHaveLength(3);
    expect(state.prefsCalls).toBe(1);
    expect(state.sessionsCalls).toBe(1);
    expect(state.store.history.map((item) => item.status)).toEqual([
      "sent",
      "sent",
      "sent",
    ]);
    await loop.run();
    expect(state.parkingQueries).toBe(4);
    expect(state.prefsCalls).toBe(1);
    state.now = new Date(state.now.getTime() + 2 * 60_000);
    await loop.run();
    expect(state.parkingQueries).toBe(5);
    expect(state.prefsCalls).toBe(2);
  });

  test("shares commute energy queries across rules of the same account and car", async () => {
    const rules = [
      alertRule("c1", { kind: "commute", deviceIds: ["dev-1"] }),
      alertRule("c2", { kind: "commute", deviceIds: ["dev-2"] }),
    ];
    const sessions = ["dev-1", "dev-2"].map(session);
    const devices = ["dev-1", "dev-2"].map(device);
    const { state, deps } = fixture({ rules, devices, sessions });
    const loop = createCustomAlertLoop(deps);
    await loop.run();
    expect(state.commuteQueries).toBe(1);
    expect(state.prefsCalls).toBe(1);
    expect(state.sessionsCalls).toBe(1);
    state.now = new Date(state.now.getTime() + 5 * 60_000);
    await loop.run();
    expect(state.commuteQueries).toBe(2);
    expect(state.prefsCalls).toBe(2);
  });

  test("runs one rerun after overlapping triggers and never overlaps ticks", async () => {
    const rules = [alertRule("p1")];
    const { state, deps } = fixture({ rules });
    let release = () => {};
    state.readStoreGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const loop = createCustomAlertLoop(deps);
    const first = loop.run();
    await loop.run();
    await loop.run();
    expect(state.readStoreCalls).toBe(1);
    release();
    await first;
    for (
      let attempt = 0;
      attempt < 20 && state.readStoreCalls < 2;
      attempt += 1
    )
      await Promise.resolve();
    expect(state.readStoreCalls).toBe(2);
    for (let attempt = 0; attempt < 10; attempt += 1) await Promise.resolve();
    expect(state.readStoreCalls).toBe(2);
  });

  test("keeps MQTT changes that arrive during a running tick", async () => {
    const rules = [alertRule("p1")];
    const { state, deps } = fixture({ rules });
    const loop = createCustomAlertLoop(deps);
    expect(state.feedListeners).toHaveLength(1);
    let release = () => {};
    state.readStoreGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const first = loop.run();
    expect(state.readStoreCalls).toBe(1);
    state.feedListeners[0]!(1);
    await Promise.resolve();
    release();
    await first;
    expect(state.parkingQueries).toBe(1);
    state.readStoreGate = null;
    await loop.run();
    expect(state.parkingQueries).toBe(2);
    await loop.run();
    expect(state.parkingQueries).toBe(2);
  });

  test("retries failed rules on the next tick and logs only safe error names", async () => {
    const rules = [alertRule("p1")];
    const { state, deps } = fixture({ rules });
    state.parkingError = Object.assign(
      new Error("address 41.0082,28.9784 token=supersecret"),
      { name: "DatabaseError" },
    );
    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      const loop = createCustomAlertLoop(deps);
      await loop.run();
      expect(state.parkingQueries).toBe(1);
      expect(log).toHaveBeenCalledTimes(1);
      const text = JSON.stringify(log.mock.calls);
      expect(text).not.toContain("41.0082");
      expect(text).not.toContain("supersecret");
      expect(text).toContain("DatabaseError");
      state.parkingError = null;
      await loop.run();
      expect(state.parkingQueries).toBe(2);
      await loop.run();
      expect(state.parkingQueries).toBe(2);
    } finally {
      log.mockRestore();
    }
  });

  test("logs an outer tick failure without leaking details", async () => {
    const { deps } = fixture();
    deps.readStore = async () => {
      throw Object.assign(new Error("postgres://reader:pass@host/teslamate"), {
        name: "StoreError",
      });
    };
    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      const loop = createCustomAlertLoop(deps);
      await loop.run();
      expect(log.mock.calls).toEqual([
        ["Custom alert check failed:", "StoreError"],
      ]);
      expect(JSON.stringify(log.mock.calls)).not.toContain("pass");
    } finally {
      log.mockRestore();
    }
  });
});
