import { describe, expect, test } from "bun:test";
import {
  rangeForecast,
  type ForecastDrive,
  type ForecastInput,
} from "./range-forecast";

const now = new Date("2027-01-01T00:00:00Z");
const input: ForecastInput = {
  now,
  batteryAt: new Date("2026-12-31T23:00:00Z"),
  usableBatteryLevel: 80,
  capacityKwh: 75,
  reservePercent: 10,
  temperatureC: 20,
};

function drive(
  distanceKm: number,
  durationMin: number,
  energyKwh: number,
  outsideTempC: number | null = 20,
): ForecastDrive {
  return {
    endAt: new Date("2026-12-30T00:00:00Z"),
    distanceKm,
    durationMin,
    energyKwh,
    outsideTempC,
  };
}

const drives = [
  drive(20, 30, 3),
  drive(20, 30, 4),
  drive(20, 30, 5),
  drive(80, 60, 12, 2),
  drive(80, 60, 16, 3),
  drive(80, 60, 20, 4),
];

describe("rangeForecast", () => {
  test("uses energy above the reserve and the distance weighted historical consumption", () => {
    const forecast = rangeForecast(drives, input);
    expect(forecast.status).toBe("ready");
    expect(forecast.usableKwh).toBeCloseTo(52.5);
    expect(forecast.sampleCount).toBe(6);
    expect(forecast.distanceKm).toBe(300);
    expect(forecast.overall?.consumptionWhPerKm).toBeCloseTo(200);
    expect(forecast.overall?.rangeKm).toBeCloseTo(262.5);
    expect(forecast.overall?.lowKm).toBeCloseTo(210);
    expect(forecast.overall?.highKm).toBeCloseTo(350);
    expect(forecast.scenarios.city.sampleCount).toBe(3);
    expect(forecast.scenarios.city.estimate?.rangeKm).toBeCloseTo(262.5);
    expect(forecast.scenarios.highway.sampleCount).toBe(3);
    expect(forecast.scenarios.highway.estimate?.rangeKm).toBeCloseTo(262.5);
    expect(forecast.scenarios.temperature.sampleCount).toBe(3);
  });

  test("uses only matching temperatures and never invents an unsupported scenario", () => {
    const forecast = rangeForecast(drives.slice(0, 3), {
      ...input,
      temperatureC: -20,
    });
    expect(forecast.overall).not.toBeNull();
    expect(forecast.scenarios.temperature).toEqual({
      sampleCount: 0,
      distanceKm: 0,
      estimate: null,
    });
    expect(forecast.scenarios.highway.estimate).toBeNull();
    const short = rangeForecast(
      [drive(5, 10, 1), drive(5, 10, 1), drive(5, 10, 1)],
      input,
    );
    expect(short.status).toBe("insufficient-drives");
    expect(short.sampleCount).toBe(3);
  });

  test("excludes unreasonable, future, stale and non-finite drive data", () => {
    const bad = [
      { ...drive(20, 30, 4), endAt: new Date("2026-09-30T00:00:00Z") },
      { ...drive(20, 30, 4), endAt: new Date("2027-01-02T00:00:00Z") },
      drive(20, 30, 0),
      drive(20, 30, 20),
      drive(20, 1, 4),
      drive(NaN, 30, 4),
    ];
    expect(rangeForecast([...drives, ...bad], input).sampleCount).toBe(
      drives.length,
    );
  });

  test("reports missing or stale inputs instead of presenting a current prediction", () => {
    expect(rangeForecast(drives, { ...input, batteryAt: null }).status).toBe(
      "missing-battery",
    );
    expect(
      rangeForecast(drives, {
        ...input,
        batteryAt: new Date("2026-12-29T00:00:00Z"),
      }).status,
    ).toBe("stale-battery");
    expect(
      rangeForecast(drives, {
        ...input,
        batteryAt: new Date("2027-01-01T01:00:00Z"),
      }).status,
    ).toBe("stale-battery");
    expect(
      rangeForecast(drives, { ...input, usableBatteryLevel: null }).status,
    ).toBe("missing-battery");
    expect(rangeForecast(drives, { ...input, capacityKwh: null }).status).toBe(
      "missing-capacity",
    );
    expect(
      rangeForecast(drives, { ...input, capacityKwh: 0 }).overall,
    ).toBeNull();
  });

  test("bounds the reserve and supports zero remaining energy", () => {
    const forecast = rangeForecast(drives, { ...input, reservePercent: 200 });
    expect(forecast.reservePercent).toBe(100);
    expect(forecast.usableKwh).toBe(0);
    expect(forecast.overall?.rangeKm).toBe(0);
    expect(
      rangeForecast(drives, { ...input, reservePercent: -1 }).reservePercent,
    ).toBe(0);
  });
});
