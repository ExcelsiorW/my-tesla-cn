import { expect, test } from "bun:test";
import { alertRoute } from "./route";

test("allows only the supported notification destinations and validates their parameters", () => {
  expect(alertRoute("/", null, null)).toBe("/");
  expect(alertRoute("/charging", null, null)).toBe("/charging");
  expect(alertRoute("/drives/timeline", "2026-12-31", null)).toEqual({
    pathname: "/drives/timeline",
    params: { day: "2026-12-31" },
  });
  expect(alertRoute("/drives/record", null, 42)).toEqual({
    pathname: "/drives/[driveId]",
    params: { driveId: "42" },
  });
  expect(alertRoute("https://example.test", null, null)).toBeNull();
  expect(alertRoute("/drives/timeline", "tomorrow", null)).toBeNull();
  expect(alertRoute("/drives/record", null, -1)).toBeNull();
});
