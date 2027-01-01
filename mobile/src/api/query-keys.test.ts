import { describe, expect, test } from "bun:test";
import {
  allStoredAnswerKeys,
  appQueryKey,
  attemptStorage,
  canKeepPrevious,
  staleSettingsKeys,
  storedAnswerKey,
} from "./query-keys";

const server = "https://one.example";

describe("query and persisted keys", () => {
  test("shares only the car list across languages", () => {
    expect(appQueryKey(server, ["cars"], "en")).toEqual([server, "cars"]);
    expect(appQueryKey(server, ["cars"], "zh-CN")).toEqual([server, "cars"]);
    expect(appQueryKey(server, ["settings"], "en")).toEqual([
      server,
      "settings",
      "en",
    ]);
    expect(appQueryKey(server, ["settings"], "zh-CN")).toEqual([
      server,
      "settings",
      "zh-CN",
    ]);
    expect(appQueryKey(server, ["overview", 7], "en")).toEqual([
      server,
      "overview",
      7,
      "en",
    ]);
  });

  test("preserves the legacy car key and isolates settings by language", () => {
    expect(storedAnswerKey(server, "cars", "en")).toBe(`cars:${server}`);
    expect(storedAnswerKey(server, "cars", "zh-CN")).toBe(`cars:${server}`);
    expect(storedAnswerKey(server, "settings", "en")).toBe(
      `settings:${server}:en`,
    );
    expect(storedAnswerKey(server, "settings", "zh-CN")).toBe(
      `settings:${server}:zh-CN`,
    );
    expect(staleSettingsKeys(server, "en")).toEqual([
      `settings:${server}`,
      `settings:${server}:zh-CN`,
    ]);
    expect(staleSettingsKeys(server, "zh-CN")).toEqual([
      `settings:${server}`,
      `settings:${server}:en`,
    ]);
    expect(allStoredAnswerKeys(server)).toEqual([
      `cars:${server}`,
      `cars:${server}:en`,
      `cars:${server}:zh-CN`,
      `settings:${server}`,
      `settings:${server}:en`,
      `settings:${server}:zh-CN`,
    ]);
  });
});

describe("previous placeholder isolation", () => {
  test("reuses only the same car, server, language and endpoint scope", () => {
    const current = appQueryKey(server, ["timeline", 1, "2026-11-01"], "en");
    expect(
      canKeepPrevious(
        appQueryKey(server, ["timeline", 1, "2026-10-31"], "en"),
        current,
      ),
    ).toBe(true);
    expect(
      canKeepPrevious(
        appQueryKey(server, ["timeline", 2, "2026-10-31"], "en"),
        current,
      ),
    ).toBe(false);
    expect(
      canKeepPrevious(
        appQueryKey("https://two.example", ["timeline", 1, "2026-10-31"], "en"),
        current,
      ),
    ).toBe(false);
    expect(
      canKeepPrevious(
        appQueryKey(server, ["timeline", 1, "2026-10-31"], "zh-CN"),
        current,
      ),
    ).toBe(false);
    expect(
      canKeepPrevious(appQueryKey(server, ["year", 1, 2026], "en"), current),
    ).toBe(false);
    expect(canKeepPrevious(undefined, current)).toBe(false);
    expect(
      canKeepPrevious([server, "timeline", 1, "2026-10-31"], current),
    ).toBe(false);
    expect(
      canKeepPrevious(
        [server, "timeline", 1, "2026-10-31", "fr"],
        [server, "timeline", 1, "2026-11-01", "fr"],
      ),
    ).toBe(false);
  });

  test("allows changed filters while keeping insight sections distinct", () => {
    const priorInsight = appQueryKey(
      server,
      ["insight", 1, "battery", "30d"],
      "en",
    );
    expect(
      canKeepPrevious(
        priorInsight,
        appQueryKey(server, ["insight", 1, "battery", "90d"], "en"),
      ),
    ).toBe(true);
    expect(
      canKeepPrevious(
        priorInsight,
        appQueryKey(server, ["insight", 1, "stats", "90d"], "en"),
      ),
    ).toBe(false);
    for (const [before, after] of [
      [
        ["report", 1, "2026-01-01", "2026-01-31"],
        ["report", 1, "2026-02-01", "2026-02-28"],
      ],
      [
        ["year", 1, 2025],
        ["year", 1, 2026],
      ],
      [
        ["briefing", 1, "week", null, "10"],
        ["briefing", 1, "month", "2026-11-01", "20"],
      ],
    ] as const) {
      expect(
        canKeepPrevious(
          appQueryKey(server, before, "en"),
          appQueryKey(server, after, "en"),
        ),
      ).toBe(true);
    }
    expect(
      canKeepPrevious(
        appQueryKey(server, ["unknown", 1, "a"], "en"),
        appQueryKey(server, ["unknown", 1, "b"], "en"),
      ),
    ).toBe(false);
  });
});

test("a storage exception does not turn a successful network operation into an error", () => {
  expect(() =>
    attemptStorage(() => {
      throw new Error("unavailable");
    }),
  ).not.toThrow();
  let called = false;
  attemptStorage(() => {
    called = true;
  });
  expect(called).toBe(true);
});
