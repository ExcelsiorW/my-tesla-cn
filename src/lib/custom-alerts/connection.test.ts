import { expect, test } from "bun:test";
import { outageStart } from "./connection";

test("a continuing outage keeps its identity after a restart and a reconnection ends it", () => {
  expect(outageStart(null, 1_000)).toBe(1_000);
  expect(outageStart(1_000, 5_000)).toBe(1_000);
  expect(outageStart(1_000, null)).toBeNull();
  expect(outageStart(null, 9_000)).toBe(9_000);
  expect(outageStart(1_000, 9_000, 1_000)).toBe(9_000);
  expect(outageStart(1_000, 1_000, 1_000)).toBe(1_000);
  expect(outageStart(1_000, 9_000, null)).toBe(9_000);
});
