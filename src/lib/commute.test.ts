import { expect, test } from "bun:test";
import { parseCommuteWindow } from "../../shared/commute-window";
import {
  compactCommute,
  expandCommute,
  analyzeCommute,
  parseCommute,
  type CommuteDrive,
} from "./commute";
import { commutePage } from "./app/commute";
import { createFormatter } from "./format";
import { defaultPreferences } from "./preferences";

const now = new Date("2026-12-22T14:00Z");
const settings = {
  driveId: 1,
  days: [0, 1, 2, 3, 4, 5, 6],
  reserve: 10,
  variants: [],
};
const battery = { capacity: 60, reading: { level: 70, at: now } };
const zone = "Asia/Shanghai";

function drives(
  count: number,
  minute: number,
  minutes: number,
  direction: CommuteDrive["direction"] = "outbound",
): CommuteDrive[] {
  return Array.from({ length: count }, (_, i) => {
    const start = new Date(Date.UTC(2026, 11, 20 - i, 0, minute));
    return {
      id: 1000 + minute * 10 + i,
      start,
      end: new Date(+start + minutes * 60000),
      direction,
      minutes,
      km: 25,
      kwh: direction === "outbound" ? 4.2 : 4.8,
      temperature: 0,
    };
  });
}

const records = [
  ...drives(5, -15, 29),
  ...drives(5, 0, 42),
  ...drives(5, 480, 38, "return"),
];

test("compares only supported 15-minute groups and floors the round trip estimate", () => {
  const report = analyzeCommute(
    [...records, ...drives(4, 15, 8)],
    settings,
    battery,
    now,
    zone,
  );
  expect(report.outbound.comparisons).toEqual([
    { early: 31, late: 32, saved: 13 },
  ]);
  expect(report.outbound.ranked.map((s) => s.median)).toEqual([29, 42]);
  expect(report.outbound.slots).toHaveLength(3);
  expect(report.trips).toBe(4);
  expect(report.available).toBe(36);
  expect(report.outbound.months[0].temperature).toBe(0);
  expect(report.outbound.variants).toEqual([]);
});

test("separates missing evidence from actual zero remaining trips", () => {
  for (const b of [
    { ...battery, capacity: null },
    { ...battery, reading: null },
    { ...battery, reading: { level: 70, at: new Date(+now - 86400001) } },
  ])
    expect(analyzeCommute(records, settings, b, now, zone).trips).toBeNull();
  expect(
    analyzeCommute(records.slice(0, -1), settings, battery, now, zone).trips,
  ).toBeNull();
  expect(
    analyzeCommute(
      records,
      settings,
      { ...battery, reading: { level: 0, at: new Date(+now - 86400000) } },
      now,
      zone,
    ).trips,
  ).toBe(0);
  const f = createFormatter(defaultPreferences, zone, "zh-CN");
  const page = commutePage([], settings, records.slice(0, 5), battery, now, f);
  expect(page.sections[0].rows[0].detail).toContain("29");
  expect(page.sections.every((s) => s.title.startsWith("去程"))).toBe(true);
  const zero = commutePage(
    [],
    settings,
    records,
    { ...battery, reading: { level: 0, at: now } },
    now,
    f,
  );
  expect(zero.sections[0].kind).toBe("roundTrips");
  expect(zero.sections[0].rows[0].value).toBe("不足 1 次");
  const missing = commutePage(
    [],
    settings,
    records,
    { ...battery, reading: null },
    now,
    f,
  );
  expect(missing.sections.some((s) => s.kind === "roundTrips")).toBe(false);
  expect(missing.sampleNote).toContain(f.t("No usable battery level."));
});

test("hides sparse commute groups without discarding drives or route labels", () => {
  const f = createFormatter(defaultPreferences, zone, "zh-CN");
  const data = [
    ...drives(5, 0, 42),
    ...drives(4, 15, 12),
    ...drives(4, 480, 18, "return"),
  ];
  const variants = data.map(({ id }, i) => ({
    id,
    route: i < 5 ? ("A" as const) : ("B" as const),
  }));
  const make = (drives: CommuteDrive[]) =>
    commutePage([], { ...settings, variants }, drives, battery, now, f);
  const sparse = make(data.slice(0, 4));
  expect(sparse.sampleNote).toContain("仅显示有效数据");
  expect(sparse.sampleNote).toContain("满 5 次");
  expect(sparse.sections).toEqual([]);
  expect(sparse.drives).toHaveLength(4);
  expect(sparse.settings?.variants).toEqual(variants);
  const page = make(data);
  expect(page.sections.map((s) => s.title)).toEqual([
    "去程 · 出发时段",
    "去程 · 已确认的走法",
    "去程 · 月度对比",
  ]);
  const [depart, routes, months] = page.sections;
  expect(depart.note).toContain("5 次行驶");
  expect(depart.rows.map((r) => r.value)).toEqual(["5 次行驶"]);
  expect(routes.rows.map((r) => r.title)).toEqual([f.t("Route {0}", "A")]);
  expect(months.rows.map((r) => r.value)).toEqual(["9 次行驶"]);
  expect(page.drives).toHaveLength(data.length);
});

test("checks weekdays, calendar groups and energy evidence independently", () => {
  const f = createFormatter(defaultPreferences, zone, "en");
  const weekly = drives(5, 0, 40).map((d, i) => ({
    ...d,
    start: new Date(+d.start - i * 6 * 86400000),
    end: new Date(+d.end - i * 6 * 86400000),
  }));
  const other = drives(4, 1, 35).map((d) => ({
    ...d,
    start: new Date(+d.start - 86400000),
    end: new Date(+d.end - 86400000),
    kwh: null,
  }));
  const page = commutePage(
    [],
    settings,
    [...weekly, ...other],
    battery,
    now,
    f,
    60,
  );
  const [depart, weekdays, months] = page.sections;
  expect(page.sections).toHaveLength(3);
  expect(depart.rows[0].value).toBe("9 drives");
  expect(weekdays.rows.map((r) => r.value)).toEqual(["5 drives"]);
  expect(months.rows.map((r) => r.title)).toEqual(["2026-12"]);
  expect(months.rows[0].detail).not.toContain("energy readings");
  expect(months.rows[0].detail).not.toContain("—");
  const valid = commutePage([], settings, drives(5, 0, 40), battery, now, f);
  expect(valid.sections.at(-1)?.rows[0].detail).toContain("5 energy readings");
});

test("groups a midnight crossing by local departure and separates confirmed routes", () => {
  const data = drives(2, -481, 30);
  const report = analyzeCommute(
    data,
    { ...settings, days: [6], variants: [{ id: data[0].id, route: "B" }] },
    battery,
    now,
    zone,
  );
  expect(report.outbound.slots.map((s) => s.key)).toEqual([95]);
  expect(report.outbound.variants[0].key).toBe("B");
  expect(report.inbound.count).toBe(0);
});

test("rejects invalid settings and drops undeclared fields", () => {
  expect(parseCommute({ ...settings, secret: "ignore" })).toEqual(settings);
  for (const v of [
    { days: [] },
    { days: [7] },
    { driveId: -3 },
    { reserve: 150 },
    { variants: [{ id: 3, route: "unknown" }] },
  ])
    expect(parseCommute({ ...settings, ...v })).toBeNull();
});

test("all 100 route labels fit in the demo cookie", () => {
  const input = {
    ...settings,
    variants: Array.from({ length: 100 }, (_, i) => ({
      id: 2147483647 - i,
      route: i % 2 ? ("A" as const) : ("B" as const),
    })),
  };
  const packed = compactCommute(input);
  expect(encodeURIComponent(JSON.stringify(packed)).length).toBeLessThan(3000);
  expect(expandCommute(packed)).toEqual(input);
  expect(expandCommute({ ...packed, variants: ["-123"] })).toBeNull();
});

test("preserves exact whole trips when binary fractions round down", () => {
  const sample = records.map((d) => ({ ...d, kwh: 2.7 }));
  const estimate = (level: number) =>
    analyzeCommute(
      sample,
      settings,
      { capacity: 60, reading: { level, at: now } },
      now,
      zone,
    ).trips;
  expect(estimate(37)).toBe(3);
  expect(estimate(36.99)).toBe(2);
});

test("uses local calendar months for seasonal evidence and preserves an unknown temperature", () => {
  const winter = drives(1, 0, 35)[0];
  const previous = {
    ...winter,
    id: 45,
    start: new Date("2026-11-30T15:50Z"),
    end: new Date("2026-11-30T16:25Z"),
    temperature: null,
  };
  const report = analyzeCommute(
    [winter, previous],
    settings,
    battery,
    now,
    zone,
  );
  expect(report.outbound.seasons.map((s) => [s.key, s.temperature])).toEqual([
    [0, 0],
    [3, null],
  ]);
  expect(report.outbound.months.map((s) => s.key)).toEqual([
    "2026-12",
    "2026-11",
  ]);
});

test("route labels survive deselecting a weekday without counting that day", () => {
  const data = drives(1, 0, 30);
  const variant = { id: data[0].id, route: "A" as const };
  const page = commutePage(
    [],
    { ...settings, days: [1], variants: [variant] },
    data,
    battery,
    now,
    createFormatter(defaultPreferences, zone, "en"),
  );
  expect(page.drives.map((d) => d.id)).toEqual([variant.id]);
  expect(page.sections.some((s) => s.title.includes("confirmed routes"))).toBe(
    false,
  );
  const restored = analyzeCommute(
    data,
    { ...page.settings!, days: [0, 1] },
    battery,
    now,
    zone,
  );
  expect(restored.outbound.variants[0].key).toBe("A");
});

test("accepts whole day windows within the available year", () => {
  for (const value of [
    null,
    undefined,
    "",
    "0",
    "366",
    "14.5",
    "1e2",
    "-7",
    " 6",
    ["90"],
  ])
    expect(parseCommuteWindow(value)).toBeNull();
  for (const days of [1, 7, 30, 42, 60, 90, 365])
    expect(parseCommuteWindow(String(days))).toBe(days);
});

test("filters all commute results before applying the five-drive rule and keeps the route editor intact", () => {
  const f = createFormatter(defaultPreferences, zone, "zh-CN");
  const labeled = {
    ...settings,
    variants: records
      .slice(0, 5)
      .map((d) => ({ id: d.id, route: "A" as const })),
  };
  const make = (days?: number) =>
    commutePage([], labeled, records, battery, now, f, days);
  const short = make(4);
  expect(short.sections).toEqual([]);
  expect(short.comparison?.label).toContain("近 4 天");
  expect(short.sampleNote).toContain("扩大对比范围");
  expect(short.drives).toHaveLength(records.length);
  expect(short.settings?.variants).toEqual(labeled.variants);
  const full = make(7);
  expect(full.comparison).toMatchObject({ days: 7, primaryCount: 3 });
  expect(full.sections[0].title).toContain("近 7 天");
  expect(full.sections.slice(1, 3).map((s) => s.title)).toEqual([
    "去程 · 出发时段",
    "返程 · 出发时段",
  ]);
  expect(full.sections.slice(3).map((s) => s.title)).toEqual([
    "去程 · 已确认的走法",
    "去程 · 月度对比",
    "返程 · 月度对比",
  ]);
  expect(make().comparison?.days).toBe(30);
  expect(make(1).comparison?.label).toContain("今天");
});

test("uses the account's local midnight and compares older seasons only inside the chosen days", () => {
  const shift = (d: CommuteDrive, ms: number) => ({
    ...d,
    start: new Date(+d.start + ms),
    end: new Date(+d.end + ms),
  });
  const midnight = new Date("2026-12-16T16:00:00Z");
  const first = records[0];
  const at = shift(first, +midnight - +first.start);
  const before = shift(at, -1);
  expect(
    analyzeCommute([at, before], settings, battery, now, zone, 6).outbound
      .count,
  ).toBe(1);
  const winter = drives(5, 0, 30);
  const summer = drives(5, 30, 35).map((d) => shift(d, -120 * 86400000));
  const make = (days: number) =>
    commutePage(
      [],
      settings,
      [...winter, ...summer],
      battery,
      now,
      createFormatter(defaultPreferences, zone, "en"),
      days,
    );
  expect(make(90).sections.at(-1)?.rows).toHaveLength(1);
  const annual = make(365);
  expect(annual.sections.at(-1)?.rows).toHaveLength(2);
  expect(
    annual.sections.find((s) => s.title.includes("Seasons"))?.rows,
  ).toHaveLength(2);
  expect(annual.sections[0].rows.some((r) => r.value === "5 drives")).toBe(
    true,
  );
  expect(annual.drives).toHaveLength(5);
});

test("keeps monthly results visible when all departure slots are sparse", () => {
  const scattered = Array.from(
    { length: 5 },
    (_, i) => drives(1, i * 15, 32)[0],
  );
  const page = commutePage(
    [],
    settings,
    scattered,
    battery,
    now,
    createFormatter(defaultPreferences, zone, "en"),
  );
  expect(page.comparison?.primaryCount).toBe(1);
  expect(page.sections.map((s) => s.title)).toEqual(["Outbound · by month"]);
});

test("shows both local years across New Year and never suggests more than 365 days", () => {
  const end = new Date("2026-12-31T16:30Z");
  for (const dateOrder of ["month-day", "day-month", "iso"] as const)
    for (const language of ["zh-CN", "en"] as const) {
      const f = createFormatter(
        { ...defaultPreferences, dateOrder },
        zone,
        language,
      );
      const page = commutePage([], settings, [], battery, end, f, 365);
      expect(page.comparison?.label.match(/202[67]/g)).toEqual([
        "2026",
        "2027",
      ]);
      expect(page.sampleNote).not.toContain("扩大对比范围");
      expect(page.sampleNote).not.toContain("longer range");
    }
});
