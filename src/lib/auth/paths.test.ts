import { describe, expect, test } from "bun:test";
import {
  accountEmail,
  authDatabasePath,
  bearerToken,
  isCalendarFeed,
  isPublicPath,
  safeNext,
  sameSiteWrite,
  trustedAddress,
} from "./paths";

describe("accountEmail", () => {
  test("normalizes a valid address and bounds the sign-in and invite keys", () => {
    expect(accountEmail(" Owner@Example.com ")).toBe("owner@example.com");
    expect(accountEmail("a".repeat(64) + "@example.com")).not.toBeNull();
    expect(accountEmail("a".repeat(65) + "@example.com")).toBeNull();
    expect(accountEmail("a@" + "b".repeat(20_000) + ".com")).toBeNull();
    expect(accountEmail(" ".repeat(20_000) + "a@example.com")).toBeNull();
    expect(accountEmail("a\u0000b@example.com")).toBeNull();
    expect(accountEmail("missing-domain")).toBeNull();
  });
});

describe("authDatabasePath", () => {
  test("sits next to the Settings file unless set", () => {
    expect(
      authDatabasePath({ PREFERENCES_FILE: "/data/preferences.json" }),
    ).toBe("/data/auth.sqlite");
    expect(authDatabasePath({ AUTH_DATABASE_FILE: " /srv/a.sqlite " })).toBe(
      "/srv/a.sqlite",
    );
  });
});

describe("safeNext", () => {
  test("keeps a path on this site and refuses any other address", () => {
    expect(safeNext("/cars/rika?x=1")).toBe("/cars/rika?x=1");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });
});

describe("bearerToken", () => {
  test("reads one bearer token and nothing else", () => {
    expect(bearerToken("Bearer abc.def")).toBe("abc.def");
    expect(bearerToken("Basic abc")).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });
});

describe("isPublicPath", () => {
  test("opens only sign-in, setup, invites, resets, pairing, and the icons", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/invite")).toBe(true);
    expect(isPublicPath("/reset")).toBe(true);
    expect(isPublicPath("/account")).toBe(false);
    expect(isPublicPath("/api/app/pair")).toBe(true);
    expect(isPublicPath("/icon.svg")).toBe(true);
    expect(isPublicPath("/cars/rika")).toBe(false);
    expect(isPublicPath("/api/cars.json")).toBe(false);
    expect(isPublicPath("/login/x")).toBe(false);
  });
});

describe("isCalendarFeed", () => {
  test("matches only the calendar file of one car", () => {
    expect(isCalendarFeed("/api/cars/2/calendar.ics")).toBe(true);
    expect(isCalendarFeed("/api/cars/2/drives.csv")).toBe(false);
    expect(isCalendarFeed("/api/cars/x/calendar.ics")).toBe(false);
    expect(isCalendarFeed("/api/cars/2/calendar.ics/x")).toBe(false);
  });
});

describe("sameSiteWrite", () => {
  test("checks Sec-Fetch-Site before the Origin and denies a missing source", () => {
    expect(
      sameSiteWrite(
        new Headers({ "sec-fetch-site": "same-origin" }),
        "a.b",
        true,
      ),
    ).toBe(true);
    expect(
      sameSiteWrite(
        new Headers({ "sec-fetch-site": "cross-site", origin: "https://a.b" }),
        "a.b",
        true,
      ),
    ).toBe(false);
    expect(sameSiteWrite(new Headers(), "a.b", true)).toBe(false);
  });

  test("checks the origin scheme, host and port on a cookie write", () => {
    const allowed = (origin: string, host = "a.b", secure = true) =>
      sameSiteWrite(new Headers({ origin }), host, secure);
    expect(allowed("https://a.b")).toBe(true);
    expect(allowed("https://a.b", "a.b:443")).toBe(true);
    expect(allowed("http://a.b:3000", "a.b:3000", false)).toBe(true);
    expect(allowed("https://c.d")).toBe(false);
    expect(allowed("https://a.b:3000")).toBe(false);
    expect(allowed("http://a.b")).toBe(false);
    expect(allowed("https://a.b", "a.b", false)).toBe(false);
    expect(allowed("null")).toBe(false);
    expect(allowed("https://a.b", "")).toBe(false);
  });
});

describe("trustedAddress", () => {
  test("reads only the header that the operator names", () => {
    const list = new Headers({
      "cf-connecting-ip": "203.0.113.5",
      "x-forwarded-for": "198.51.100.9, 192.0.2.1",
    });
    expect(trustedAddress(list, undefined)).toBeNull();
    expect(trustedAddress(list, "CF-Connecting-IP")).toBe("203.0.113.5");
    expect(trustedAddress(list, "x-forwarded-for")).toBe("192.0.2.1");
    expect(trustedAddress(list, "x-real-ip")).toBeNull();
  });

  test("refuses a value that is not an address", () => {
    expect(
      trustedAddress(
        new Headers({ "x-real-ip": "a".repeat(100) }),
        "x-real-ip",
      ),
    ).toBeNull();
    expect(
      trustedAddress(new Headers({ "x-real-ip": "<script>" }), "x-real-ip"),
    ).toBeNull();
    expect(
      trustedAddress(new Headers({ "x-real-ip": "2001:db8::1" }), "x-real-ip"),
    ).toBe("2001:db8::1");
  });
});
