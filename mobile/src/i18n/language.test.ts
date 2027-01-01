import { expect, test } from "bun:test";
import { appLanguage, appTranslate } from "./language";

test("only an explicit supported language selects Chinese", () => {
  expect(appLanguage("zh-CN")).toBe("zh-CN");
  expect(appLanguage("en")).toBe("en");
  expect(appLanguage(null)).toBe("en");
  expect(appLanguage("zh-TW")).toBe("en");
});

test("templates preserve private names and unknown messages", () => {
  expect(appTranslate("zh-CN", "Show {0}", "Battery")).toBe("显示Battery");
  expect(appTranslate("en", "Show {0}", "Battery")).toBe("Show Battery");
  expect(appTranslate("zh-CN", "A private car name")).toBe(
    "A private car name",
  );
});
