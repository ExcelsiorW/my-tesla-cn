import { describe, expect, test } from "bun:test";
import { batteryHistoricalEstimates } from "./battery-history";
import { briefingPeriod } from "./briefing-period";
import { reportTotals, reportCard, reportPage, todayLine } from "./briefing";
import {
  forecastCard,
  parkingCard,
  reserveChoice,
  periodObservations,
} from "./briefing-vehicle";
import type { BriefingDay } from "./briefing-sql";
import { createFormatter } from "./format";
import { appFormatter } from "./app/locale";
import { defaultPreferences } from "./preferences";
import { parkingAnalysis } from "./parking-analysis";
import { rangeForecast } from "./range-forecast";

const now = new Date("2026-12-31T17:30:00Z");
const zone = "Asia/Shanghai";
const f = createFormatter(defaultPreferences, zone, "zh-CN");
const row: BriefingDay = {
  day: "2027-01-01",
  km: 30,
  drives: 2,
  minutes: 50,
  used: 4.5,
  measuredKm: 30,
  longest: 21,
  bestWhPerKm: 125,
  charges: 2,
  priced: 1,
  estimated: 1,
  cost: 0,
  added: 12,
};

describe("calendar reporting", () => {
  test("respects local New Year, week preference and the equivalent elapsed part of last week", () => {
    const dates = briefingPeriod(now, zone, "monday", "week");
    expect(dates.first).toBe("2026-12-28");
    expect(dates.last).toBe("2027-01-01");
    expect(dates.current.end).toEqual(now);
    expect(dates.prior.end.toISOString()).toBe("2026-12-24T17:30:00.000Z");
    expect(dates.next).toBeNull();
    expect(briefingPeriod(now, zone, "sunday", "week").first).toBe(
      "2026-12-27",
    );
    expect(briefingPeriod(now, zone, "sunday", "month").previous).toBe(
      "2026-12-01",
    );
  });
  test("has 23 and 25 hour completed days in New York", () => {
    for (const [day, hours] of [
      ["2026-03-08", 23],
      ["2026-11-01", 25],
    ] as const) {
      const dates = briefingPeriod(
        now,
        "America/New_York",
        "monday",
        "day",
        day,
      );
      expect(dates.current.end.getTime() - dates.current.start.getTime()).toBe(
        hours * 3600000,
      );
      expect(dates.ongoing).toBeFalse();
    }
  });
  test("caps prior month at the end of leap February and handles invalid inputs", () => {
    const march = briefingPeriod(
      new Date("2024-03-31T12:00:00Z"),
      "UTC",
      "monday",
      "month",
    );
    expect(march.prior.end.toISOString()).toBe("2024-03-01T00:00:00.000Z");
    const feb = briefingPeriod(now, "UTC", "monday", "month", "2024-02-12");
    expect(feb.last).toBe("2024-02-29");
    expect(feb.next).toBe("2024-03-01");
    expect(feb.yearAgo?.end.toISOString()).toBe("2023-03-01T00:00:00.000Z");
    for (const key of ["2025-02-29", "9999-12-31", "bad", "0001-01-01"])
      expect(briefingPeriod(now, zone, "monday", "x", key).first).toBe(
        "2027-01-01",
      );
  });
  test("keeps measured distance separate, distinguishes zero and missing costs and avoids unsafe comparisons", () => {
    const unmeasured = {
      ...row,
      measuredKm: 0,
      used: null,
      cost: null,
      priced: 0,
      estimated: 0,
    };
    expect(reportTotals([row, unmeasured])).toMatchObject({
      km: 60,
      used: 4.5,
      efficiency: 150,
      cost: 0,
    });
    expect(reportTotals([unmeasured])).toMatchObject({
      cost: null,
      efficiency: null,
      used: null,
    });
    const dates = briefingPeriod(now, zone, "monday", "week");
    const report = reportCard(
      dates,
      [row, unmeasured],
      [{ ...row, cost: 20 }],
      [],
      f,
    );
    expect(report.notes.join(" ")).toContain("里程 +100.0%");
    expect(report.notes.join(" ")).not.toContain("充电费用 -100");
    expect(report.notes.join(" ")).toContain("有能耗记录");
    expect(reportCard(dates, [], [row], [], f).metrics).toEqual([]);
  });
  test("keeps the phone and web consistent for previous months, YoY and zero baselines", () => {
    const dates = briefingPeriod(now, zone, "monday", "month", "2026-12-01");
    const build = (formatter: typeof f) =>
      reportPage(
        dates,
        reportCard(
          dates,
          [row],
          [{ ...row, km: 0 }],
          [{ ...row, km: 20 }],
          formatter,
        ),
        null,
        null,
        formatter,
      );
    const web = build(f);
    expect(build(appFormatter(defaultPreferences, zone, "zh-CN"))).toEqual(web);
    expect(web.report.title).toBe("用车月报");
    expect(web.report.notes.join(" ")).toContain("+50.0%");
    expect(JSON.stringify(web)).not.toMatch(/Infinity|NaN/);
  });
  test("presents insufficient forecast evidence honestly and formats range scenarios in miles", () => {
    const input = {
      now,
      batteryAt: now,
      usableBatteryLevel: 60,
      capacityKwh: 60,
      temperatureC: 20,
      reservePercent: reserveChoice("untrusted"),
    };
    expect(input.reservePercent).toBe(10);
    expect(reserveChoice("0")).toBe(0);
    expect(reserveChoice("20")).toBe(20);
    expect(forecastCard(rangeForecast([], input), 20, f).metrics).toHaveLength(
      0,
    );
    const drive = {
      endAt: now,
      distanceKm: 10,
      durationMin: 20,
      energyKwh: 1.5,
      outsideTempC: 20,
    };
    const miles = createFormatter(
      { ...defaultPreferences, distance: "mi" },
      zone,
    );
    const forecast = forecastCard(
      rangeForecast([drive, drive, drive], input),
      20,
      miles,
    );
    expect(forecast.metrics[0].value).toBe("124 mi");
    expect(forecast.metrics[3].value).toBe("—");
  });
  test("does not equate offline time to sleep or claim a cause for a Sentry change", () => {
    const day = 86400000;
    const stops = Array.from({ length: 6 }, (_, i) => ({
      start: new Date(now.getTime() - (i + 1) * day),
      end: new Date(now.getTime() - i * day),
      durationS: 86400,
      asleepS: 0,
      offlineS: 3600,
      onlineS: 0,
      startLevel: 80,
      endLevel: i ? 79 : 74,
    }));
    const parking = parkingCard(
      parkingAnalysis(stops, {
        now,
        sentryEvents: [
          { kind: "sentry", value: true, at: now.getTime() - 1000 },
        ],
      }),
      f,
    );
    expect(parking.warning).toBeTrue();
    expect(parking.metrics.find((m) => m.label === "休眠")?.value).toBe(
      "0 分钟",
    );
    expect(parking.notes.join(" ")).toContain("哨兵模式已开启");
    expect(parking.notes.join(" ")).toContain("无法确定");
  });
});

test("in-progress comparisons align the local clock across DST changes", () => {
  const spring = briefingPeriod(
    new Date("2026-03-08T16:00Z"),
    "America/New_York",
    "monday",
  );
  expect(spring.prior.end.toISOString()).toBe("2026-03-07T17:00:00.000Z");
  const fall = briefingPeriod(
    new Date("2026-11-01T17:00Z"),
    "America/New_York",
    "monday",
  );
  expect(fall.prior.end.toISOString()).toBe("2026-10-31T16:00:00.000Z");
});

test("calendar highlights require comparable capacity estimates and no future readings", () => {
  const dates = briefingPeriod(now, zone, "monday", "month", "2026-12-01");
  const session = (month: string, kwh: number) => ({
    at: new Date(month + "T00:00Z"),
    usableLevel: 80,
    kwh,
    limited: false,
  });
  const capacity = [
    session("2026-11-11", 60),
    session("2026-11-15", 60),
    session("2026-11-18", 60),
    session("2026-12-11", 59),
    session("2026-12-12", 59),
    session("2026-12-13", 59),
    session("2027-01-10", 57),
  ];
  const estimates = (reference: number | null) =>
    batteryHistoricalEstimates(
      capacity.map((row, id) => ({
        ...row,
        id,
        addedKwh: 25,
        outsideC: 10,
        odometerKm: id * 1000,
        rate: id === 6 ? 0.11 : null,
        fallbackRate: 0.2,
        ratedRangeKm: row.kwh * 4,
        rangeKm: row.kwh * 4,
      })),
      reference,
      new Date("2027-01-12"),
    ).map(({ estimate }) => estimate);
  const empty = parkingAnalysis([], { now });
  expect(periodObservations(dates.current, empty, estimates(null), f)).toEqual(
    [],
  );
  const notes = periodObservations(dates.current, empty, estimates(60), f);
  expect(notes.join(" ")).toContain("100.0% → 98.3%");
  const report = reportCard(dates, [row], [], [], f);
  expect(report.notes.join(" ")).toContain("能耗最低");
});

test("partial exports retain local cutoff and cost coverage without vehicle identifiers or location", () => {
  const dates = briefingPeriod(now, zone, "monday", "week");
  const day = { ...row, measuredKm: 12 };
  const report = reportCard(dates, [day], [], [], f);
  const page = reportPage(dates, report, null, null, f, [
    day,
    { ...row, day: "2026-12-31", km: 15 },
  ]);
  expect(page.days.map((d) => d.share)).toEqual([1, 0.5]);
  expect(page.shareDates).toContain("01:30");
  expect(page.shareDates).not.toContain(zone);
  expect(page.report.metrics[5]).toMatchObject({
    label: "已计费部分",
    detail: "已计费 1/2 次，其中 1 次为估算",
  });
  expect(page.report.metrics[2].detail).toContain("12 km");
});

test("overview filters overlapping and unfinished events to match the brief", () => {
  const start = new Date("2026-12-31T16:00:00Z");
  const drive = {
    id: 1,
    start,
    end: now,
    distanceKm: 12,
    from: "Hidden",
    to: "Office",
  };
  const result = todayLine(
    {
      drives: [drive, { ...drive, start: new Date(start.getTime() - 100) }],
      charges: [
        {
          id: 2,
          start,
          end: null,
          place: "Hidden",
          energyAddedKwh: 42,
          fast: true,
        },
      ],
      states: [],
    },
    start,
    now,
    f,
  );
  expect(result).toBe("今日行驶 12 km · 1 次行驶 · 充入 0.0 kWh");
});
