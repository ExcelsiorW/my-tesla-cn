import { expect, test } from "bun:test";
import { demoDatabaseAvailable, isDemoMode } from "./mode";

test("turns demo mode on only for 1 or true", () => {
  expect(isDemoMode({ DEMO_MODE: "1" })).toBe(true);
  expect(isDemoMode({ DEMO_MODE: " True " })).toBe(true);
  expect(isDemoMode({ DEMO_MODE: "0" })).toBe(false);
  expect(isDemoMode({})).toBe(false);
});

test("marks the demo database unavailable only for INCLUDE_DEMO_DB=0", () => {
  expect(demoDatabaseAvailable({})).toBe(true);
  expect(demoDatabaseAvailable({ DEMO_DB_INCLUDED: "1" })).toBe(true);
  expect(demoDatabaseAvailable({ DEMO_DB_INCLUDED: " 0 " })).toBe(false);
});
