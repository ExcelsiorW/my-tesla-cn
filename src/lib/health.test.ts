import { describe, expect, jest, spyOn, test } from "bun:test";
import { checkHealth, createHealthProbe } from "./health";
import { DatabaseConfigError } from "./database-config";

const hidden = "The database did not answer. The server log has the reason.";

describe("checkHealth", () => {
  test("reports ok when the database answers", async () => {
    expect(await checkHealth(async () => [{ "?column?": 1 }])).toEqual({
      httpStatus: 200,
      body: { status: "ok", database: "ok" },
    });
  });

  test("reports a database error as degraded without its text", async () => {
    const result = await checkHealth(async () => {
      throw new Error('password authentication failed for user "reader"');
    });
    expect(result).toEqual({
      httpStatus: 503,
      body: { status: "degraded", database: "unreachable", detail: hidden },
    });
  });

  test("logs a safe diagnostic without the driver's input or credentials", async () => {
    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const error of [
        Object.assign(new Error("secret"), { code: "28P01", input: "secret" }),
        new Error("secret"),
        new DatabaseConfigError("Set DATABASE_URL."),
        Object.assign(
          new Error(
            "Demo mode requires an image built with INCLUDE_DEMO_DB=1 (default). Rebuild without INCLUDE_DEMO_DB=0.",
          ),
          { name: "DemoUnavailableError" },
        ),
      ]) {
        await checkHealth(async () => {
          throw error;
        });
      }
      expect(log.mock.calls).toEqual([
        ["Health check:", "Database error 28P01"],
        ["Health check:", "Database connection failed."],
        ["Health check:", "Set DATABASE_URL."],
        [
          "Health check:",
          "Demo mode requires an image built with INCLUDE_DEMO_DB=1 (default). Rebuild without INCLUDE_DEMO_DB=0.",
        ],
      ]);
    } finally {
      log.mockRestore();
    }
  });

  test("reports a database that does not answer in time", async () => {
    const result = await checkHealth(() => new Promise(() => {}), 20);
    expect(result.httpStatus).toBe(503);
    expect(result.body).toMatchObject({ detail: hidden });
  });
});

describe("createHealthProbe", () => {
  test("allows one recovery ping for a stalled driver and isolates late completions", async () => {
    jest.useFakeTimers({ now: 0 });
    try {
      const first = Promise.withResolvers<void>();
      const second = Promise.withResolvers<void>();
      const ping = jest
        .fn()
        .mockImplementationOnce(() => first.promise)
        .mockImplementationOnce(() => second.promise)
        .mockResolvedValue(undefined);
      const probe = createHealthProbe(ping);
      const initial = probe();
      jest.advanceTimersByTime(29_999);
      expect((await initial).httpStatus).toBe(503);
      expect(probe()).toBe(initial);
      jest.advanceTimersByTime(1);
      const recovery = probe();
      expect(recovery).not.toBe(initial);
      jest.advanceTimersByTime(60_000);
      expect((await recovery).httpStatus).toBe(503);
      expect(probe()).toBe(recovery);
      expect(ping).toHaveBeenCalledTimes(2);
      first.resolve();
      await first.promise;
      await Promise.resolve();
      second.resolve();
      await second.promise;
      await Promise.resolve();
      expect((await probe()).httpStatus).toBe(200);
      expect(ping).toHaveBeenCalledTimes(3);
    } finally {
      jest.useRealTimers();
    }
  });

  test("coalesces concurrent pings, including while a timed-out query finishes", async () => {
    const pending = Promise.withResolvers<void>();
    let calls = 0;
    const probe = createHealthProbe(
      () => (++calls === 1 ? pending.promise : Promise.resolve()),
      15,
    );
    const first = probe();
    expect(probe()).toBe(first);
    expect((await first).httpStatus).toBe(503);
    expect(probe()).toBe(first);
    expect(calls).toBe(1);
    pending.resolve();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect((await probe()).httpStatus).toBe(200);
    expect(calls).toBe(2);
  });

  test("allows a retry after a synchronous configuration failure", async () => {
    let calls = 0;
    const probe = createHealthProbe(() => {
      if (++calls === 1) throw new DatabaseConfigError("Set DATABASE_URL.");
      return Promise.resolve();
    });
    expect((await probe()).httpStatus).toBe(503);
    expect((await probe()).httpStatus).toBe(200);
  });
});
