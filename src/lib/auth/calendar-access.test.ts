import { describe, expect, test } from "bun:test";
import {
  calendarAccess,
  calendarHash,
  calendarRequest,
  matchesCalendarHash,
} from "./calendar-access";
import { hashSecret, sameHash } from "./tokens";

describe("calendar access", () => {
  test("checks the canonical car number and an explicit choice or the default", () => {
    expect(calendarAccess(1, "drives")).toEqual({ carId: 1, scope: "drives" });
    expect(calendarAccess("99999", "charges")).toEqual({
      carId: 99999,
      scope: "charges",
    });
    expect(calendarAccess(1, undefined)).toEqual({ carId: 1, scope: "all" });
    expect(calendarRequest("1", new URLSearchParams())).toEqual({
      carId: 1,
      scope: "all",
    });
    for (const car of [
      "01",
      "1e1",
      "1.0",
      " 1",
      0,
      -1,
      1.5,
      100000,
      null,
      [1],
    ]) {
      expect(calendarAccess(car, "all")).toBeNull();
    }
    for (const show of ["", "trips", "ALL", ["all"]]) {
      expect(calendarAccess(1, show)).toBeNull();
    }
    for (const query of ["show=drives&show=all", "token=a&token=b"]) {
      expect(calendarRequest("1", new URLSearchParams(query))).toBeNull();
    }
  });

  test("reads old secrets but a new one does not validate on an old server", () => {
    const secret = "sample";
    const access = { carId: 1, scope: "drives" } as const;
    const legacy = hashSecret(secret);
    const scoped = calendarHash(secret, access);
    expect(
      sameHash(
        scoped,
        hashSecret('["my-tesla/calendar/v2",1,"drives","sample"]'),
      ),
    ).toBe(true);
    expect(sameHash(scoped, legacy)).toBe(false);
    expect(matchesCalendarHash(legacy, secret, access)).toBe(true);
    expect(
      matchesCalendarHash(legacy, secret, { carId: 2, scope: "all" }),
    ).toBe(true);
    expect(matchesCalendarHash(legacy, "other", access)).toBe(false);
    expect(matchesCalendarHash(scoped, "other", access)).toBe(false);
  });
});
