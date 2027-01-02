import { describe, expect, test } from "bun:test";
import { createFormatter } from "../format";
import { translations } from "../language";
import { defaultPreferences } from "../preferences";
import {
  formatIslandActivity,
  islandActivity,
  rawIslandActivity,
  type RawIslandActivity,
} from "./island";
import { liveView } from "./view";

const f = createFormatter(defaultPreferences, "Europe/Istanbul");
const island = (values: Record<string, string>) =>
  islandActivity(liveView(values, {}, 0), f);

describe("islandActivity", () => {
  test("shows nothing for a parked car that is up to date", () => {
    expect(
      island({
        shift_state: "P",
        version: "2026.20.3",
        update_available: "false",
      }),
    ).toBeNull();
  });

  test("shows the download progress of an update", () => {
    expect(
      island({
        update_available: "true",
        update_version: "2026.32.1",
        download_perc: "42.4",
      }),
    ).toMatchObject({
      key: "software",
      title: "Downloading update",
      value: "42%",
      progress: 42.4,
    });
  });

  test("shows the version of an update that is ready", () => {
    expect(
      island({ update_available: "true", update_version: "2026.32.1" }),
    ).toMatchObject({
      title: "Update ready",
      value: "2026.32.1",
      progress: null,
    });
  });

  test("shows an install before a finished download", () => {
    expect(
      island({
        update_available: "true",
        download_perc: "100",
        install_perc: "65",
      }),
    ).toMatchObject({ title: "Installing update", progress: 65 });
  });

  test("puts a charge before a waiting update", () => {
    expect(
      island({
        charging_state: "Charging",
        charger_power: "11",
        time_to_full_charge: "1.5",
        update_available: "true",
      }),
    ).toMatchObject({ key: "charging", value: "11 kW", tone: "charge" });
  });

  test("puts a drive before a charge", () => {
    expect(
      island({ shift_state: "D", speed: "62", charging_state: "Charging" }),
    ).toMatchObject({ key: "driving", title: "Driving", value: "62 km/h" });
  });
});

describe("rawIslandActivity", () => {
  test("serializes only the minimal island payload without locations", () => {
    const view = liveView(
      {
        shift_state: "D",
        speed: "62",
        lat: "41.0082",
        longitude: "28.9784",
        active_route: JSON.stringify({
          destination: "Private Home",
          miles_to_arrival: 3,
        }),
      },
      {},
      0,
    );
    const raw = rawIslandActivity(view);
    expect(raw).toEqual({ kind: "driving", gear: "D", speedKmh: 62 });
    const text = JSON.stringify(raw);
    expect(text).not.toContain("Private Home");
    expect(text).not.toContain("41.0082");
    expect(text).not.toContain("longitude");
  });

  test("round-trips the countdown timestamp through JSON", () => {
    const fullAt = 1_000 + 1.5 * 3_600_000;
    const view = liveView(
      {
        charging_state: "Charging",
        charger_power: "11",
        time_to_full_charge: "1.5",
      },
      { time_to_full_charge: 1_000 },
      1_000,
    );
    const raw = rawIslandActivity(view);
    expect(raw).toEqual({ kind: "charging", powerKw: 11, fullAtMs: fullAt });
    const restored = JSON.parse(JSON.stringify(raw)) as RawIslandActivity;
    const formatted = formatIslandActivity(restored, {
      distance: "km",
      numberStyle: "comma-dot",
      t: translations("en"),
    });
    expect(formatted).toMatchObject({
      key: "charging",
      icon: "plug-zap",
      title: "Charging",
      value: "11 kW",
      tone: "charge",
      fullAtMs: fullAt,
    });
    expect(typeof formatted.fullAtMs).toBe("number");
  });

  test("formats speed in miles and local number styles", () => {
    const view = liveView({ shift_state: "D", speed: "100" }, {}, 0);
    const raw = rawIslandActivity(view)!;
    const formatted = formatIslandActivity(raw, {
      distance: "mi",
      numberStyle: "dot-comma",
      t: translations("en"),
    });
    expect(formatted).toMatchObject({
      key: "driving",
      title: "Driving",
      value: "62 mph",
      fullAtMs: null,
    });
    expect(
      formatIslandActivity(
        { kind: "charging", powerKw: 1234, fullAtMs: null },
        {
          distance: "km",
          numberStyle: "dot-comma",
          t: translations("en"),
        },
      ),
    ).toMatchObject({ value: "1.234 kW", fullAtMs: null });
  });

  test("islandActivity reuses the raw and format helpers", () => {
    const view = liveView(
      {
        update_available: "true",
        update_version: "2026.32.1",
        download_perc: "42.4",
      },
      {},
      0,
    );
    expect(islandActivity(view, f)).toEqual(
      formatIslandActivity(rawIslandActivity(view)!, {
        distance: f.settings.distance,
        numberStyle: f.settings.numberStyle,
        t: f.t,
      }),
    );
  });
});
