import { expect, test } from "bun:test";
import { connectionIsActive, retireConnection } from "./active";

test("retiring one connection cannot revive its pending work after reconnecting", () => {
  const old = { url: "https://example.test", token: "old" };
  const next = { url: old.url, token: "new" };
  expect(connectionIsActive(old)).toBe(true);
  retireConnection(old);
  expect(connectionIsActive(old)).toBe(false);
  expect(connectionIsActive(next)).toBe(true);
});
