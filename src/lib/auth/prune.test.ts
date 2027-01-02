import {
  afterEach,
  beforeEach,
  expect,
  jest,
  mock,
  spyOn,
  test,
} from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

mock.module("server-only", () => ({}));
mock.module("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers(),
}));

const { authStore, startAuthPruning } = await import("./session");

const t0 = Date.UTC(2026, 9, 18, 12);
const hour = 60 * 60 * 1000;
let dir: string | null = null;

function useStoreFile(): string {
  dir = mkdtempSync(join(tmpdir(), "my-tesla-prune-"));
  const file = join(dir, "auth.sqlite");
  process.env.AUTH_DATABASE_FILE = file;
  return file;
}

function clearGlobal(name: string): void {
  delete (globalThis as unknown as Record<symbol, unknown>)[
    Symbol.for(`my-tesla.${name}`)
  ];
}

beforeEach(() => {
  clearGlobal("auth-prune");
  clearGlobal("auth-store");
  delete process.env.DEMO_MODE;
});

afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  const store = (
    globalThis as unknown as Record<symbol, { close?: () => void } | undefined>
  )[Symbol.for("my-tesla.auth-store")];
  store?.close?.();
  clearGlobal("auth-prune");
  clearGlobal("auth-store");
  delete process.env.AUTH_DATABASE_FILE;
  delete process.env.DEMO_MODE;
  if (dir) {
    rmSync(dir, { recursive: true, force: true });
    dir = null;
  }
});

test("skips demo mode without touching the database", () => {
  jest.useFakeTimers({ now: t0 });
  const file = useStoreFile();
  process.env.DEMO_MODE = "1";
  startAuthPruning();
  expect(jest.getTimerCount()).toBe(0);
  expect(existsSync(file)).toBe(false);
});

test("registers one hourly timer no matter how often it starts", () => {
  jest.useFakeTimers({ now: t0 });
  useStoreFile();
  const store = authStore();
  const prune = spyOn(store, "prune").mockImplementation(() => {});
  try {
    startAuthPruning();
    startAuthPruning();
    expect(jest.getTimerCount()).toBe(1);
    jest.advanceTimersByTime(hour);
    expect(prune).toHaveBeenCalledTimes(1);
  } finally {
    prune.mockRestore();
  }
});

test("prunes expired records and keeps active sessions", () => {
  jest.useFakeTimers({ now: t0 });
  const file = useStoreFile();
  startAuthPruning();
  const store = authStore();
  const user = store.createFirstAdmin(
    { email: "owner@example.com", name: "Owner", passwordHash: "hash" },
    t0,
  );
  if (!user) throw new Error("no admin");
  const active = store.createSession(
    { userId: user.id, kind: "web", status: "active", ip: null },
    t0,
  );
  const expired = store.createSession(
    { userId: user.id, kind: "web", status: "active", ip: null },
    t0 - 40 * 86_400_000,
  );
  const check = new DatabaseSync(file);
  try {
    const count = (id: string) =>
      (
        check
          .prepare("select count(*) as count from sessions where id = ?")
          .get(id) as { count: number }
      ).count;
    expect(count(active.session.id)).toBe(1);
    expect(count(expired.session.id)).toBe(1);
    jest.advanceTimersByTime(hour);
    expect(count(active.session.id)).toBe(1);
    expect(count(expired.session.id)).toBe(0);
    expect(store.sessionActive(active.session.id, t0)).toBe(true);
  } finally {
    check.close();
  }
});

test("isolates prune failures and keeps later cycles running", () => {
  jest.useFakeTimers({ now: t0 });
  useStoreFile();
  const store = authStore();
  let calls = 0;
  const prune = spyOn(store, "prune")
    .mockImplementationOnce(() => {
      throw new Error("disk token secret");
    })
    .mockImplementation(() => {
      calls += 1;
    });
  const log = spyOn(console, "error").mockImplementation(() => {});
  try {
    startAuthPruning();
    jest.advanceTimersByTime(hour);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret");
    jest.advanceTimersByTime(hour);
    expect(calls).toBe(1);
  } finally {
    prune.mockRestore();
    log.mockRestore();
  }
});
