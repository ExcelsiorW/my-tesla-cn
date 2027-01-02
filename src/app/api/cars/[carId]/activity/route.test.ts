import { beforeEach, describe, expect, mock, test } from "bun:test";
import { preferencesCookieName } from "@/lib/demo/preferences-cookie";
import { liveView } from "@/lib/live/view";

type StoredSession = {
  session: { id: string };
  user: { email: string; name: string };
} | null;

const state = {
  signedIn: null as StoredSession,
  live: null as {
    connected: boolean;
    hasValues: boolean;
    view: ReturnType<typeof liveView>;
  } | null,
  stored: null as unknown,
  storedByUser: {} as Record<string, unknown>,
  liveCalls: 0,
  postgresCalls: 0,
  cookieValue: undefined as string | undefined,
};

function denyPostgres(): never {
  state.postgresCalls += 1;
  throw new Error("PostgreSQL access is not allowed");
}

mock.module("server-only", () => ({}));
mock.module("next/server", () => ({ connection: async () => {} }));
mock.module("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) =>
      name === preferencesCookieName && state.cookieValue !== undefined
        ? { value: state.cookieValue }
        : undefined,
  }),
}));
mock.module("@/lib/auth/session", () => ({
  currentSession: async () => state.signedIn,
  apiUnauthorized: async (signedIn: StoredSession | undefined) => {
    const user = signedIn === undefined ? state.signedIn : signedIn;
    if (process.env.DEMO_MODE === "1" || user) return null;
    return Response.json(
      { error: "Sign in to My Tesla." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  },
}));
mock.module("@/lib/live/live", () => ({
  getLive: async () => {
    state.liveCalls += 1;
    return state.live;
  },
}));
mock.module("@/lib/preferences-store", () => ({
  readUserPreferences: async (user: string) =>
    user in state.storedByUser ? state.storedByUser[user] : state.stored,
}));
mock.module("@/lib/database", () => ({
  database: () => denyPostgres(),
}));
mock.module("@/lib/web-locale", () => ({
  getWebFormatter: async () => denyPostgres(),
}));
mock.module("@/lib/viewer", () => ({
  getPreferences: async () => denyPostgres(),
  baseline: async () => denyPostgres(),
  getTimeZone: async () => denyPostgres(),
}));

const { GET } = await import("./route");

function request(carId = "1") {
  return GET(new Request("http://localhost/api/cars/1/activity"), {
    params: Promise.resolve({ carId }),
  } as never);
}

function liveFeed() {
  return {
    connected: true,
    hasValues: true,
    view: liveView(
      {
        charging_state: "Charging",
        charger_power: "11",
        time_to_full_charge: "1.5",
        latitude: "41.0082",
        longitude: "28.9784",
      },
      { time_to_full_charge: 1_000 },
      1_000,
    ),
  };
}

beforeEach(() => {
  state.signedIn = null;
  state.live = null;
  state.stored = null;
  state.storedByUser = {};
  state.liveCalls = 0;
  state.postgresCalls = 0;
  state.cookieValue = undefined;
  delete process.env.DEMO_MODE;
});

describe("GET /api/cars/[carId]/activity", () => {
  test("serves the minimal island payload without touching PostgreSQL on a cold cache", async () => {
    process.env.DEMO_MODE = "1";
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const body = (await response.json()) as {
      activity: Record<string, unknown>;
      renderedAt: number;
    };
    expect(state.postgresCalls).toBe(0);
    expect(state.liveCalls).toBe(1);
    expect(typeof body.renderedAt).toBe("number");
    expect(body.activity).toEqual({
      kind: "charging",
      powerKw: 11,
      fullAtMs: 1_000 + 1.5 * 3_600_000,
    });
    expect(typeof body.activity.fullAtMs).toBe("number");
    const text = JSON.stringify(body);
    expect(text).not.toContain("41.0082");
    expect(text).not.toContain("28.9784");
    expect(text).not.toContain("latitude");
  });

  test("requires a session outside demo mode", async () => {
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(401);
    expect(state.liveCalls).toBe(0);
    expect(state.postgresCalls).toBe(0);
  });

  test("reads overview.live from local preferences for a signed-in viewer", async () => {
    state.signedIn = {
      session: { id: "s1" },
      user: { email: "driver@example.com", name: "Driver" },
    };
    state.stored = { overview: { live: false } };
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(200);
    expect((await response.json()).activity).toBeNull();
    expect(state.liveCalls).toBe(0);
    expect(state.postgresCalls).toBe(0);
  });

  test("falls back to the owner preferences when the viewer has none", async () => {
    state.signedIn = {
      session: { id: "s1" },
      user: { email: "driver@example.com", name: "Driver" },
    };
    state.storedByUser = { owner: { overview: { live: false } } };
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(200);
    expect((await response.json()).activity).toBeNull();
    expect(state.liveCalls).toBe(0);
    expect(state.postgresCalls).toBe(0);
  });

  test("keeps personal preferences ahead of the owner preferences", async () => {
    state.signedIn = {
      session: { id: "s1" },
      user: { email: "driver@example.com", name: "Driver" },
    };
    state.storedByUser = {
      "driver@example.com": { overview: { live: true } },
      owner: { overview: { live: false } },
    };
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(200);
    expect((await response.json()).activity).not.toBeNull();
    expect(state.liveCalls).toBe(1);
    expect(state.postgresCalls).toBe(0);
  });

  test("reads overview.live from the demo preference cookie", async () => {
    process.env.DEMO_MODE = "1";
    state.cookieValue = JSON.stringify({ overview: { live: false } });
    state.live = liveFeed();
    const response = await request();
    expect(response.status).toBe(200);
    expect((await response.json()).activity).toBeNull();
    expect(state.liveCalls).toBe(0);
  });

  test("hides the island while the live feed is disconnected", async () => {
    process.env.DEMO_MODE = "1";
    state.live = {
      connected: false,
      hasValues: false,
      view: liveView({}, {}, 0),
    };
    const response = await request();
    expect((await response.json()).activity).toBeNull();
    expect(state.liveCalls).toBe(1);
  });

  test("rejects an invalid car id", async () => {
    process.env.DEMO_MODE = "1";
    const response = await request("abc");
    expect(response.status).toBe(404);
  });
});
