import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { demoUnavailableMessage } from "./demo/mode";
import { checkHealth } from "./health";

let openCalls = 0;

mock.module("server-only", () => ({}));
mock.module("./database-client", () => ({
  openTeslaMate: () => {
    openCalls += 1;
    throw new Error("The real database must not open.");
  },
}));

const { database, DemoUnavailableError } = await import("./database");

function clearDatabaseCache(): void {
  delete (globalThis as unknown as Record<symbol, unknown>)[
    Symbol.for("my-tesla.database")
  ];
}

beforeEach(() => {
  openCalls = 0;
  clearDatabaseCache();
  delete process.env.DEMO_MODE;
  delete process.env.DEMO_DB_INCLUDED;
  delete process.env.DATABASE_URL;
});

describe("demo database guard", () => {
  test("rejects demo mode in a slim image instead of falling back to the real database", async () => {
    process.env.DEMO_MODE = "1";
    process.env.DEMO_DB_INCLUDED = "0";
    process.env.DATABASE_URL = "postgres://reader@invalid.example/teslamate";
    expect(() => database()).toThrow(DemoUnavailableError);
    try {
      database();
    } catch (error) {
      expect(error).toBeInstanceOf(DemoUnavailableError);
      expect((error as Error).name).toBe("DemoUnavailableError");
      expect((error as Error).message).toBe(demoUnavailableMessage);
    }
    expect(openCalls).toBe(0);
    const log = spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await checkHealth(async () =>
        Promise.resolve().then(() => database()`select 1`),
      );
      expect(result.httpStatus).toBe(503);
      expect(result.body).toMatchObject({
        status: "degraded",
        database: "unreachable",
      });
      expect(openCalls).toBe(0);
      expect(JSON.stringify(log.mock.calls)).toContain("INCLUDE_DEMO_DB=1");
    } finally {
      log.mockRestore();
    }
  });

  test("uses the demo client when the image includes the demo database", () => {
    process.env.DEMO_MODE = "1";
    const sql = database();
    expect(typeof sql).toBe("function");
    expect(openCalls).toBe(0);
  });

  test("opens the real database outside demo mode", () => {
    expect(() => database()).toThrow("The real database must not open.");
    expect(openCalls).toBe(1);
  });
});
