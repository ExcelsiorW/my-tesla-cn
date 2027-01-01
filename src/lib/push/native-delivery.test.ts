import { expect, test } from "bun:test";
import { nativeChargeCovered, recordNativeCharge } from "./native-delivery";

test("native charging notices cover only the same car, phone and stop", () => {
  const stop = Date.parse("2026-12-31T12:00:00Z");
  recordNativeCharge(31001, "phone-a", stop + 5_000);
  expect(
    nativeChargeCovered(31001, "phone-a", new Date(stop).toISOString()),
  ).toBe(true);
  expect(
    nativeChargeCovered(31001, "phone-b", new Date(stop).toISOString()),
  ).toBe(false);
  expect(
    nativeChargeCovered(31002, "phone-a", new Date(stop).toISOString()),
  ).toBe(false);
  expect(
    nativeChargeCovered(
      31001,
      "phone-a",
      new Date(stop + 3 * 60_000).toISOString(),
    ),
  ).toBe(false);
});
