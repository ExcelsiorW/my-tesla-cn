import { describe, expect, test } from "bun:test";
import { translations } from "./language";
import { variantLine } from "./vehicle";
import { webVariant } from "./web-variant";

const zh = { language: "zh-CN", t: translations("zh-CN") } as const;
const en = { language: "en", t: translations("en") } as const;
const base = {
  model: "3",
  marketingName: null,
  trimBadging: null,
  modelYear: null,
  exteriorColor: null,
};

function fullDescription(car: Parameters<typeof webVariant>[0]) {
  return webVariant(car, zh).full;
}

describe("Chinese vehicle descriptions", () => {
  test("uses the same phone label for both long range drivetrains and retains the full versions", () => {
    const car = { ...base, exteriorColor: "StealthGrey", marketingName: "LR" };
    expect(webVariant({ ...car, trimBadging: "74D" }, zh)).toEqual({
      compact: "Model 3+ · 星空灰",
      full: "Model 3 长续航全轮驱动版 · 星空灰",
    });
    expect(webVariant({ ...car, trimBadging: "74" }, zh)).toEqual({
      compact: "Model 3+ · 星空灰",
      full: "Model 3 长续航后轮驱动版 · 星空灰",
    });
  });

  test("uses the Chinese trim and paint on the web without changing English", () => {
    const car = {
      ...base,
      model: "Y",
      marketingName: "SR",
      trimBadging: "50",
      exteriorColor: "StealthGrey",
    };
    expect(webVariant(car, zh)).toEqual({
      compact: "Model Y · 星空灰",
      full: "Model Y 后轮驱动版 · 星空灰",
    });
    expect(webVariant(car, en).compact).toBe("Model Y SR · Stealth Grey");
    expect(webVariant(car, en).full).toBe(variantLine(car));
  });

  test.each([
    ["3", "SR+", null, "Model 3"],
    ["3", "RWD", null, "Model 3"],
    ["3", "LR", "74", "Model 3+"],
    ["3", "LR AWD", "74D", "Model 3+"],
    ["3", "LR AWD Performance", "P74D", "Model 3P"],
    ["3", null, "P74D", "Model 3P"],
    ["Y", null, "74D", "Model Y+"],
    ["Y", "Long Range Rear-Wheel Drive", null, "Model Y+"],
    ["Y", "Performance", null, "Model YP"],
    ["Y", "L", null, "Model Y L"],
    ["Y", null, null, "Model Y"],
    ["S", "LR", "100D", "Model S 长续航版"],
    ["X", "Plaid", "P100D", "Model X Plaid"],
    ["3", "AWD", null, "Model 3 全轮驱动版"],
    ["3", "Special Edition", "74D", "Model 3 Special Edition"],
  ] as const)(
    "shows a compact label for %s %s %s",
    (model, marketingName, trimBadging, expected) => {
      const car = {
        ...base,
        model,
        marketingName,
        trimBadging,
        exteriorColor: "StealthGrey",
      };
      expect(webVariant(car, zh).compact).toBe(expected + " · 星空灰");
    },
  );

  test.each([
    ["RWD", "后轮驱动版"],
    ["SR+", "标准续航升级版"],
    ["MR", "中续航版"],
    ["LR", "长续航版"],
    ["LR RWD", "长续航后轮驱动版"],
    ["LR AWD", "长续航全轮驱动版"],
    ["Long Range All-Wheel Drive", "长续航全轮驱动版"],
    ["LR AWD Performance", "高性能全轮驱动版"],
    ["Performance", "高性能版"],
  ])("recognizes %s", (marketingName, expected) => {
    expect(fullDescription({ ...base, marketingName })).toBe(
      `Model 3 ${expected}`,
    );
  });

  test.each([
    ["3", "50", 2021, "Model 3 标准续航升级版"],
    ["3", "50", 2022, "Model 3 后轮驱动版"],
    ["3", "50", null, "Model 3"],
    ["3", "62", null, "Model 3 中续航版"],
    ["3", "P74D", null, "Model 3 高性能全轮驱动版"],
    ["Y", "50", null, "Model Y 后轮驱动版"],
    ["Y", "74", null, "Model Y 长续航后轮驱动版"],
    ["Y", "74d", null, "Model Y 长续航全轮驱动版"],
    ["S", "74D", null, "Model S"],
    ["X", "P100D", null, "Model X"],
  ] as const)(
    "uses %s badge %s in %p only where conclusive",
    (model, trimBadging, modelYear, expected) => {
      expect(fullDescription({ ...base, model, trimBadging, modelYear })).toBe(
        expected,
      );
    },
  );

  test("keeps explicit editions and limits badge refinements to matching trims", () => {
    const car = { ...base, trimBadging: "74", marketingName: "LR" };
    expect(webVariant(car, zh).full).toBe("Model 3 长续航后轮驱动版");
    expect(fullDescription({ ...car, marketingName: "LR AWD" })).toBe(
      "Model 3 长续航全轮驱动版",
    );
    expect(fullDescription({ ...car, model: "S", marketingName: "LR+" })).toBe(
      "Model S 长续航升级版",
    );
    expect(
      fullDescription({ ...car, model: "X", marketingName: "Plaid" }),
    ).toBe("Model X Plaid");
  });

  test.each([
    ["StealthGray", "星空灰"],
    ["Stealth Grey", "星空灰"],
    ["$PN01", "星空灰"],
    ["PN00", "快银"],
    ["Quicksilver", "快银"],
    ["PearlWhiteMultiCoat", "珍珠白"],
    ["Blue", "深海蓝"],
    ["MidnightSilverMetallic", "冷光银"],
    ["RedMulticoat", "中国红"],
    ["ultra_red", "烈焰红"],
    ["DiamondBlack", "星钻黑"],
    ["BlackDiamond", "星钻黑"],
    ["GlacierBlue", "冰河蓝"],
    ["MarineBlue", "海洋蓝"],
  ])("recognizes paint %s", (exteriorColor, expected) => {
    expect(fullDescription({ ...base, exteriorColor })).toBe(
      `Model 3 · ${expected}`,
    );
  });

  test("uses an explicit model even for paint associated with a different model", () => {
    const gold = {
      ...base,
      model: "Model Y L",
      exteriorColor: "StarlightGold",
    };
    expect(fullDescription(gold)).toBe("Model Y L · 星光金");
    expect(fullDescription({ ...gold, model: "Y" })).toBe("Model Y · 星光金");
    expect(
      fullDescription({
        ...base,
        model: "Cybertruck",
        exteriorColor: "Stainless",
      }),
    ).toBe("赛博越野旅行车 · 不锈钢原色");
  });

  test("preserves custom text and omits missing parts", () => {
    expect(fullDescription({ ...base, model: null })).toBe("Tesla");
    expect(
      fullDescription({
        ...base,
        marketingName: "Home",
        trimBadging: "74D",
        exteriorColor: "Settings",
      }),
    ).toBe("Model 3 Home · Settings");
    expect(fullDescription({ ...base, exteriorColor: "定制 Blue" })).toBe(
      "Model 3 · 定制 Blue",
    );
    expect(
      fullDescription({ ...base, exteriorColor: "  ", marketingName: " " }),
    ).toBe("Model 3");
  });
});
