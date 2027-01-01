import { describe, expect, test } from "bun:test";
import { createFormatter } from "../format";
import { defaultPreferences } from "../preferences";
import { batteryPage, type BatteryInput } from "./battery";
import { hasValue } from "./values";

const f = createFormatter(defaultPreferences, "Europe/Istanbul");
const now = new Date("2026-10-17T15:00:00Z");

const empty: BatteryInput = {
  capacity: [],
  usableKwhNew: null,
  latest: { rangeAt100Km: null, at: null },
  totals: { sessions: 0, addedKwh: 0, usedKwh: 0, acKwh: 0, dcKwh: 0 },
  levels: [],
  charges: [],
  idle: [],
  minimumKwh: 45,
  levelTrend: [],
  ranges: { byTemperature: [], byLevel: [] },
  states: [],
  lfpBattery: false,
};

describe("batteryPage", () => {
  test("supplies the same independent chart filters and context in both languages", () => {
    const points = [10, 12, 20, 22].map((outsideC, index) => ({
      at: new Date(Date.UTC(2026, 9, 1 + index)),
      kwh: 60 - index,
      usableLevel: 80,
      limited: false,
      rangeKm: 400,
      odometerKm: index * 5000,
      outsideC,
    }));
    const input = {
      ...empty,
      capacity: points,
      usableKwhNew: 60,
      chargingContext: { dcKwh: 20, knownKwh: 50, unknownKwh: 10 },
    };
    const english = batteryPage(input, "7d", f, now);
    const chinese = batteryPage(
      input,
      "all",
      createFormatter(defaultPreferences, "Europe/Istanbul", "zh-CN"),
      now,
    );
    expect(english.hero[0]?.value.text).toBe(chinese.hero[0]?.value.text);
    const options = (page: typeof english) =>
      page.sections
        .flatMap((section) => section.panels.flatMap((panel) => panel.blocks))
        .find((block) => block.kind === "chart-options");
    const en = options(english);
    const zh = options(chinese);
    if (en?.kind !== "chart-options" || zh?.kind !== "chart-options")
      throw new Error("Missing chart choices");
    expect(
      en.charts.find(
        (item) => item.axis === "distance" && item.temperature === "cold",
      )?.chart?.points,
    ).toHaveLength(2);
    expect(zh.axes.map((item) => item.label)).toEqual(["日期", "总里程"]);
    expect(JSON.stringify(english.sections)).toContain(
      "40.0% of classified energy",
    );
    expect(JSON.stringify(chinese.sections)).toContain(
      "直流快充占已分类充电电量的 40.0%",
    );
  });
  test("says how many long charges the health estimate needs", () => {
    const page = batteryPage(empty, "30d", f, now);
    expect(page.hero[0]).toMatchObject({
      label: "Health",
      value: { text: "—" },
      detail: "Needs 3 charges of 45 kWh or more",
    });
    expect(page.hero.map((stat) => stat.label)).toEqual(["Health"]);
    expect(page.heroBlocks).toEqual([]);
    expect(page.sections[1]).toMatchObject({
      title: "Habits",
      subtitle: "Last 30 days",
      period: true,
    });
    const blocks = page.sections.flatMap((section) =>
      section.panels.flatMap((panel) => panel.blocks),
    );
    expect(blocks.every((block) => block.kind === "note")).toBe(true);
  });

  test("gives the same fractional threshold used to qualify charges", () => {
    const page = batteryPage({ ...empty, minimumKwh: 14.5 }, "7d", f, now);
    expect(page.hero[0].detail).toBe("Needs 3 charges of 14.5 kWh or more");
  });

  test("shows the range at 100% without a capacity estimate", () => {
    const page = batteryPage(
      { ...empty, latest: { rangeAt100Km: 400, at: now } },
      "30d",
      f,
      now,
    );
    expect(page.hero.map((stat) => stat.label)).toEqual([
      "Health",
      "Range at 100%",
    ]);
  });

  test("says No record in one cell of an idle row without a range or a power", () => {
    const period = (
      hour: number,
      rangeLostKm: number | null,
      energyKwh: number | null,
    ) => ({
      start: new Date(Date.UTC(2026, 9, 16, hour)),
      end: new Date(Date.UTC(2026, 9, 16, hour + 8)),
      durationS: 28_800,
      standby: 0.9,
      levelLost: 1,
      rangeLostKm,
      energyKwh,
    });
    const idleOf = (idle: BatteryInput["idle"]) => {
      const blocks = batteryPage({ ...empty, idle }, "30d", f, now)
        .sections.flatMap((section) => section.panels)
        .find((panel) => panel.title === "Idle drain")?.blocks;
      const stats = blocks?.find((block) => block.kind === "stats");
      const table = blocks?.find((block) => block.kind === "table");
      return {
        stats:
          stats?.kind === "stats" ? stats.stats.map((stat) => stat.label) : [],
        rows:
          table?.kind === "table"
            ? table.rows.map((row) => row.cells.map((cell) => cell.text))
            : [],
      };
    };
    const mixed = idleOf([
      period(0, 2, 0.3),
      period(8, null, null),
      period(16, 2, null),
    ]);
    expect(mixed.rows[0]).toHaveLength(3);
    expect(mixed.rows[0]?.[1]).toContain("km");
    expect(mixed.rows[0]?.[2]).toContain("W");
    expect(mixed.rows[1]).toEqual([expect.any(String), "No record"]);
    expect(mixed.rows[2]).toEqual([expect.any(String), "2.0 km", "No record"]);
    expect(mixed.rows.flat().every(hasValue)).toBe(true);
    expect(mixed.stats).not.toContain("Average power");
    const complete = idleOf([period(0, 2, 0.3), period(8, null, null)]);
    expect(complete.stats).toContain("Average power");
  });

  test("explains the health with the number of the stat", () => {
    const page = batteryPage(
      {
        ...empty,
        usableKwhNew: 78,
        capacity: [78, 77.6, 77.5].map((kwh, index) => ({
          at: new Date(Date.UTC(2026, 9, 1 + index)),
          kwh,
          usableLevel: 80,
          limited: false,
          rangeKm: 500,
          odometerKm: 4_120,
        })),
      },
      "30d",
      f,
      now,
    );
    const health = page.hero[0];
    expect(health?.value.text).toBe("99.5%");
    expect(health?.value.note).toContain(health?.value.text ?? "");
    expect(health?.value.note).toContain("About 99.6% at 4,120 km.");
    expect(health?.value.note).toContain("TeslaMate lists 78.0 kWh");
    expect(page.hero[1]?.detail).toBe("When new 78.0 kWh");
    expect(page.heroBlocks[0]).toMatchObject({
      kind: "progress",
      end: "77.6 of 78.0 kWh",
    });
  });

  const capacity = [...Array<number>(10).fill(80), 200, 76, 75, 74, 73, 72].map(
    (kwh, index) => ({
      at: new Date(Date.UTC(2026, 9, 1 + index)),
      kwh,
      rangeKm: 500,
      odometerKm: 70000,
      usableLevel: 80,
      limited: false,
    }),
  );

  test("lists only weighted charges newest first and keeps the full history", () => {
    const charges = capacity.map((point, index) => ({
      ...point,
      chargeId: index + 1,
      limited: index === 14,
    }));
    for (const language of ["zh-CN", "en"] as const) {
      const formatter = createFormatter(
        defaultPreferences,
        "Asia/Shanghai",
        language,
      );
      const page = batteryPage(
        { ...empty, capacity: charges },
        "all",
        formatter,
        now,
      );
      const blocks = page.sections[0]!.panels[0]!.blocks;
      const list = blocks.find((block) => block.kind === "records");
      if (list?.kind !== "records") throw new Error("Missing charges");
      expect(list.rows.map((row) => row.target)).toEqual(
        [16, 15, 14, 13, 12].map((id) => ({ kind: "charge", id })),
      );
      expect(list.rows[1]!.detail).toContain("160.0");
      expect(JSON.stringify(blocks)).toContain(
        language === "zh-CN"
          ? "只有最近 5 次有效充电"
          : "5 most recent qualifying charges",
      );
      expect(page.hero[0]!.detail).toContain("16");
      const chart = page.sections[0]!.panels[1]!.blocks.find(
        (block) => block.kind === "chart-options",
      );
      if (chart?.kind !== "chart-options") throw new Error("Missing history");
      expect(
        chart.charts.find((c) => c.axis === "date" && c.temperature === "all")
          ?.chart?.points,
      ).toHaveLength(16);
    }
  });

  test("does not claim to hide records when every charge participates", () => {
    for (const count of [0, 1, 3, 5]) {
      const page = batteryPage(
        { ...empty, capacity: capacity.slice(0, count) },
        "all",
        f,
        now,
      );
      const blocks = page.sections[0]!.panels[0]!.blocks;
      const list = blocks.find((block) => block.kind === "records");
      expect(list?.kind === "records" ? list.rows.length : 0).toBe(count);
      expect(JSON.stringify(blocks)).not.toContain("zero weight");
    }
  });

  test("compares with early records without grading against a new car", () => {
    const page = batteryPage({ ...empty, capacity }, "7d", f, now);
    expect(page.hero[0]).toMatchObject({
      value: { text: "91.3%", tone: null },
      detail: "Last 5 of 16 charges",
    });
    expect(page.hero[0].value.note).toContain("first 10 qualifying charges");
    expect(page.hero[0].value.note).not.toContain("fleet");
    expect(page.hero[1].detail).toBe("Baseline 80.0 kWh");
    expect(page.heroBlocks[0]).toMatchObject({
      kind: "progress",
      share: 0.9125,
      end: "73.0 of 80.0 kWh",
    });
    expect(page.heroBlocks[1]).toMatchObject({
      kind: "note",
      text: expect.stringContaining("90.0% to 95.0%"),
    });
  });

  test("labels a growing reference and translates the estimate for the web", () => {
    const zh = createFormatter(defaultPreferences, "Asia/Shanghai", "zh-CN");
    const page = batteryPage(
      { ...empty, capacity: capacity.slice(0, 3) },
      "all",
      zh,
      now,
    );
    expect(page.hero[0].value.text).toBe("100.0%");
    expect(page.hero[0].detail).toBe("根据 3 次有效充电估算");
    expect(page.hero[0].value.note).toContain("有效充电满 10 次前");
    expect(page.hero[1].detail).toBe("暂定基准 80.0 kWh");
    expect(page.heroBlocks[1]).toMatchObject({
      text: expect.stringContaining("最近一次有效充电"),
    });
    const full = batteryPage({ ...empty, capacity }, "all", zh, now);
    expect(full.hero[0].detail).toBe("有效充电 16 次，取近 5 次");
    expect(full.hero[1].detail).toBe("初期基准 80.0 kWh");
    expect(full.hero[0].value.note).toContain("前 10 次有效充电");
  });

  test("can explain a configured baseline without a mileage reading", () => {
    const page = batteryPage(
      {
        ...empty,
        capacity: capacity.map((p) => ({ ...p, odometerKm: null })),
        usableKwhNew: 100,
      },
      "all",
      f,
      now,
    );
    expect(page.hero[0].value.text).toBe("73.0%");
    expect(page.hero[0].value.note).toContain("73.0%");
    expect(page.hero[0].value.note).toContain("100.0 kWh");
    expect(page.hero[0].value.tone).toBeNull();
  });

  test("splits the charged energy into AC and DC shares", () => {
    const page = batteryPage(
      {
        ...empty,
        totals: {
          sessions: 4,
          addedKwh: 100,
          usedKwh: 110,
          acKwh: 75,
          dcKwh: 25,
        },
      },
      "all",
      f,
      now,
    );
    const energy = page.sections[0]?.panels.find(
      (panel) => panel.title === "Charging energy",
    );
    expect(energy?.blocks[0]).toMatchObject({
      kind: "stats",
      stats: [
        { label: "Added", value: { text: "100 kWh" }, detail: "4 sessions" },
        { label: "Efficiency", value: { text: "91%" } },
      ],
    });
    expect(energy?.blocks[1]).toMatchObject({
      kind: "shares",
      rows: [
        {
          label: "AC",
          share: 0.75,
          text: "75 kWh · 75%",
          color: "charge",
        },
        {
          label: "DC fast",
          share: 0.25,
          text: "25 kWh · 25%",
          color: "primary",
        },
      ],
    });
    expect(page.sections[1]?.subtitle).toBe("All records");
  });

  test("adds the charge level, the car states, the projected range, and the advice", () => {
    const day = 24 * 60 * 60 * 1000;
    const page = batteryPage(
      {
        ...empty,
        lfpBattery: true,
        charges: [
          {
            startLevel: 50,
            endLevel: 100,
            endAt: new Date(now.getTime() - 2 * day),
          },
        ],
        levelTrend: [
          { at: new Date(now.getTime() - day), level: 80, usableLevel: 80 },
          { at: now, level: 70, usableLevel: 70 },
        ],
        states: [
          { state: "online", seconds: 3600 },
          { state: "asleep", seconds: 3 * 3600 },
        ],
        ranges: {
          byTemperature: [
            { value: 10, samples: 1, rangeKm: 400, level: 80, usableLevel: 80 },
            { value: 20, samples: 1, rangeKm: 420, level: 80, usableLevel: 80 },
          ],
          byLevel: [
            { value: 50, samples: 1, rangeKm: 250, level: 50, usableLevel: 50 },
            { value: 80, samples: 1, rangeKm: 410, level: 80, usableLevel: 80 },
          ],
        },
      },
      "30d",
      f,
      now,
    );
    const panels = page.sections.flatMap((section) => section.panels);
    const titled = (title: string) =>
      panels.find((item) => item.title === title);
    const advice = titled("Charging advice")?.blocks ?? [];
    expect(advice[0]).toMatchObject({
      kind: "note",
      role: "body",
      text: expect.stringContaining("LFP battery"),
    });
    expect(advice[1]).toMatchObject({
      role: "body",
      text: "The last full charge was 2 days ago.",
    });
    expect(advice.at(-1)).toMatchObject({
      kind: "note",
      role: "caption",
      text: expect.stringContaining("TeslaMate sets the battery type"),
    });
    expect(titled("Charge level (%)")?.blocks[0]?.kind).toBe("chart");
    const levels = titled("Charge start and end levels")?.blocks[0];
    expect(
      levels?.kind === "chart" &&
        levels.chart.left.ticks.map((tick) => tick.value),
    ).toEqual([0, 1]);
    expect(titled("Time in each state")?.blocks[0]).toMatchObject({
      kind: "shares",
      rows: [
        { label: "Online", share: 0.25 },
        { label: "Asleep", share: 0.75 },
        { label: "Offline", share: 0 },
      ],
    });
    expect(titled("Time in each state")?.blocks[1]).toEqual({
      kind: "note",
      role: "caption",
      text: "Online includes driving and charging.",
    });
    expect(
      titled("Projected range (km)")?.blocks.map((block) =>
        block.kind === "chart" ? block.chart.caption : block.kind,
      ),
    ).toEqual(["By outside temperature (°C)", "By battery level (%)"]);
  });
});
