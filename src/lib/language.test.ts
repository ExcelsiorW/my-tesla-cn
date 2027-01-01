import { describe, expect, test } from "bun:test";
import { createFormatter } from "./format";
import { dayWindow } from "./insights";
import { placeLanguage, resolveLanguage, translations } from "./language";
import { liveTiles } from "./live/tiles";
import { liveView } from "./live/view";
import { defaultPreferences, parsePreferences } from "./preferences";
import { timelineView } from "./timeline-view";
import messages from "./zh-CN.json";

const zh = createFormatter(defaultPreferences, "Asia/Shanghai", "zh-CN");
const en = createFormatter(defaultPreferences, "Asia/Shanghai");

describe("Web language", () => {
  test("prefers explicit choices and preserves old settings", () => {
    expect(parsePreferences({ distance: "mi" })).toMatchObject({
      webLanguage: "auto",
      distance: "mi",
    });
    expect(parsePreferences({ webLanguage: "invalid" }).webLanguage).toBe(
      "auto",
    );
    const { webLanguage } = parsePreferences({ webLanguage: "zh-CN" });
    expect(resolveLanguage(webLanguage, "en-GB")).toBe("zh-CN");
    expect(resolveLanguage("en", "zh-CN")).toBe("en");
  });
  test("matches the preferred supported browser language", () => {
    expect(resolveLanguage("auto", "zh-CN,zh;q=0.9,en;q=0.8")).toBe("zh-CN");
    expect(resolveLanguage("auto", "fr, zh-Hans;q=0.8, en;q=0.4")).toBe(
      "zh-CN",
    );
    expect(resolveLanguage("auto", "zh;q=0.1, en-US;q=0.9")).toBe("en");
    expect(resolveLanguage("auto", "zh;q=0")).toBe("en");
    expect(resolveLanguage("auto", null)).toBe("en");
  });
  test("localizes missing places for web pages and keeps native language independent", () => {
    const page = new Headers({
      accept: "text/html",
      "accept-language": "zh-Hans",
    });
    expect(placeLanguage("auto", page)).toBe("zh-CN");
    expect(placeLanguage("en", page)).toBe("en");
    const navigation = new Headers({ rsc: "1", accept: "*/*" });
    expect(placeLanguage("zh-CN", navigation)).toBe("zh-CN");
    const native = new Headers({
      accept: "application/json",
      "accept-language": "zh-CN",
    });
    expect(placeLanguage("zh-CN", native)).toBe("en");
    native.set("x-my-tesla-language", "zh-CN");
    expect(placeLanguage("en", native)).toBe("zh-CN");
    native.set("x-my-tesla-language", "unsupported");
    expect(placeLanguage("zh-CN", native)).toBe("en");
  });
  test("preserves the placeholders of each message", () => {
    const fields = (s: string) => s.match(/\{\d+\}/g)?.sort() ?? [];
    for (const [key, value] of Object.entries(messages)) {
      expect(value.trim().length).toBeGreaterThan(0);
      expect(fields(value), key).toEqual(fields(key));
    }
  });
  test("does not translate or recursively interpolate user input", () => {
    const t = translations("zh-CN");
    expect(t("Drive to {0}", "Home {0} $&")).toBe("驶往 Home {0} $&");
    expect(t("New English text")).toBe("New English text");
    expect(t("constructor")).toBe("constructor");
    expect(en.t("Drive to {0}", "家")).toBe("Drive to 家");
  });
  test("uses the account time zone and keeps number and unit preferences", () => {
    const now = new Date("2026-12-30T16:10:00Z");
    expect(zh.day(now, now)).toBe("今天");
    expect(zh.day(new Date("2026-12-30T15:50:00Z"), now)).toBe("昨天");
    expect(en.day(now, now)).toBe("Today");
    expect(zh.duration(67)).toBe("1小时7分");
    expect(zh.distance(12.3)).toBe(en.distance(12.3));
    const iso = createFormatter(
      { ...defaultPreferences, dateOrder: "iso" },
      "Asia/Shanghai",
      "zh-CN",
    );
    expect(iso.date(now)).toBe("2026-12-31");
  });
  test("translates the presentation of a timeline without changing the records", () => {
    const window = dayWindow("2026-12-30", "Asia/Shanghai");
    const records = {
      states: [],
      charges: [],
      drives: [
        {
          id: 1,
          start: new Date("2026-12-30T02:00Z"),
          end: new Date("2026-12-30T02:30Z"),
          from: "Home",
          to: "Charging",
          distanceKm: 20,
        },
      ],
    };
    const local = timelineView(records, window, window.end, zh);
    const original = timelineView(records, window, window.end, en);
    expect(local.drivingMin).toBe(30);
    expect(local.segments).toEqual(original.segments);
    expect(local.rows.find((r) => r.target?.kind === "drive")?.title).toBe(
      "驶往 Charging",
    );
  });
  test("keeps MQTT state identifiers and the displayed power separate from labels", () => {
    const view = liveView({
      charging_state: "Charging",
      charger_power: "11",
      charge_limit_soc: "80",
      locked: "true",
    });
    expect(
      liveTiles(view, zh).find((tile) => tile.key === "charging"),
    ).toMatchObject({ title: "充电", detail: "11 kW · 上限 80%" });
    expect(
      liveTiles(view, en).find((tile) => tile.key === "charging")?.detail,
    ).toBe("11 kW · Limit 80%");
  });
});
