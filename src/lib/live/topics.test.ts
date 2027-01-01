import { describe, expect, test } from "bun:test";
import { parseTopic, topicFilter, withMessage } from "./topics";
import { liveView, liveViewTopics } from "./view";

describe("topicFilter", () => {
  test("matches one level of car topics", () => {
    expect(topicFilter(null)).toBe("teslamate/cars/+/+");
    expect(topicFilter("account_0")).toBe("teslamate/account_0/cars/+/+");
  });
});

describe("parseTopic", () => {
  test("reads the car and the key", () => {
    expect(parseTopic("teslamate/cars/2/locked", null, 4)).toEqual({
      carId: 2,
      key: "locked",
      refreshOnly: false,
    });
    expect(
      parseTopic("teslamate/account_0/cars/7/charge_limit_soc", "account_0", 2),
    ).toEqual({ carId: 7, key: "charge_limit_soc", refreshOnly: false });
  });

  test("keeps every key the view reads, including conditional and dynamic topics", () => {
    const keys = new Set<string>();
    for (const gear of ["P", "D"]) {
      liveView(
        new Proxy<Record<string, string>>(
          {},
          {
            get(_, key) {
              if (typeof key === "string") keys.add(key);
              return key === "shift_state" ? gear : undefined;
            },
          },
        ),
      );
    }
    expect([...liveViewTopics].sort()).toEqual([...keys].sort());
    for (const key of [...keys, "display_name"]) {
      expect(parseTopic(`teslamate/cars/1/${key}`, null, 1)).toEqual({
        carId: 1,
        key,
        refreshOnly: false,
      });
    }
  });

  test.each([
    "latitude",
    "longitude",
    "battery_level",
    "usable_battery_level",
    "odometer",
    "outside_temp",
    "charge_energy_added",
    "charger_voltage",
    "charger_actual_current",
  ])("only refreshes database-backed %s", (key) => {
    expect(parseTopic(`teslamate/cars/1/${key}`, null, 2)).toEqual({
      carId: 1,
      key,
      refreshOnly: true,
    });
  });

  test("bounds message bytes, with room for long routes and zero-length clears", () => {
    const topic = "teslamate/cars/32767/display_name";
    const route = "teslamate/cars/1/active_route";
    expect(parseTopic(topic, null, 0)).not.toBeNull();
    expect(parseTopic(topic, null, 16 * 1024)).not.toBeNull();
    expect(parseTopic(topic, null, 16 * 1024 + 1)).toBeNull();
    expect(parseTopic(route, null, 256 * 1024)).not.toBeNull();
    expect(parseTopic(route, null, 256 * 1024 + 1)).toBeNull();
  });

  test.each([
    "teslamate/cars/2",
    "teslamate/cars/x/locked",
    "teslamate/cars/0/locked",
    "teslamate/cars/01/locked",
    "teslamate/cars/-2/locked",
    "teslamate/cars/2.0/locked",
    "teslamate/cars/2e1/locked",
    "teslamate/cars/0x2/locked",
    "teslamate/cars/32768/locked",
    "teslamate/cars/9007199254740993/locked",
    "teslamate/cars/2/locked/",
    "teslamate/cars/2/__proto__",
    "teslamate/cars/2/vin",
    "teslamate/cars/2/geofence",
    "teslamate/cars/2/active_route_destination",
    "teslamate/cars/2/tpms_pressure_unknown",
    "teslamate/cars/2/a/b",
    "teslamate/account_0/cars/2/locked",
    "homeassistant/sensor/2/config",
  ])("ignores %s", (topic) => {
    expect(parseTopic(topic, null, 1)).toBeNull();
  });
});

describe("withMessage", () => {
  test("stores a new value and keeps the same object for a repeat", () => {
    const first = withMessage({}, "locked", "true");
    expect(first).toEqual({ locked: "true" });
    expect(withMessage(first, "locked", "true")).toBe(first);
  });

  test("removes a value when TeslaMate clears the topic", () => {
    const values = { locked: "true", geofence: "Home" };
    expect(withMessage(values, "geofence", "")).toEqual({ locked: "true" });
    expect(withMessage(values, "missing", "")).toBe(values);
  });

  test("stores only displayed JSON fields without changing the view", () => {
    const route = {
      destination: "Home",
      miles_to_arrival: 8,
      minutes_to_arrival: 13,
      energy_at_arrival: 73,
      traffic_minutes_delay: 2,
      location: { latitude: 1, longitude: 2 },
    };
    const raw = {
      active_route: JSON.stringify(route),
      software_update: JSON.stringify({
        latest_version: "2026.7",
        extra: "unused",
      }),
    };
    const first = withMessage({}, "active_route", raw.active_route);
    const saved = withMessage(first, "software_update", raw.software_update);
    expect(liveView(saved)).toEqual(liveView(raw));
    expect(saved.active_route).not.toContain("location");
    expect(saved.software_update).not.toContain("unused");
    const moved = JSON.stringify({
      ...route,
      location: { latitude: 3, longitude: 4 },
    });
    expect(withMessage(saved, "active_route", moved)).toBe(saved);
    expect(
      liveView(withMessage(saved, "active_route", '{"error":"gone"}')).route,
    ).toBeNull();
    expect(withMessage(saved, "active_route", "")).not.toHaveProperty(
      "active_route",
    );
    expect(withMessage(saved, "active_route", "malformed")).toHaveProperty(
      "active_route",
      "{}",
    );
  });
});
