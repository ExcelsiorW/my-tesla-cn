import type { AppLanguage } from "../i18n/language";

export type StoredAnswer = "cars" | "settings";

export function appQueryKey(
  server: string,
  key: readonly unknown[],
  language: AppLanguage,
): unknown[] {
  return key[0] === "cars" ? [server, ...key] : [server, ...key, language];
}

export function storedAnswerKey(
  server: string,
  name: StoredAnswer,
  language: AppLanguage,
): string {
  const base = `${name}:${server}`;
  return name === "cars" ? base : `${base}:${language}`;
}

export function allStoredAnswerKeys(server: string): string[] {
  return (["cars", "settings"] as const).flatMap((name) => [
    `${name}:${server}`,
    `${name}:${server}:en`,
    `${name}:${server}:zh-CN`,
  ]);
}

export function staleSettingsKeys(
  server: string,
  language: AppLanguage,
): string[] {
  return [
    `settings:${server}`,
    storedAnswerKey(server, "settings", language === "en" ? "zh-CN" : "en"),
  ];
}

export function canKeepPrevious(
  previous: readonly unknown[] | undefined,
  current: readonly unknown[],
): boolean {
  if (!previous || previous.length !== current.length) return false;
  const [server, family, carId] = current;
  const expectedLength =
    family === "timeline" || family === "year"
      ? 5
      : family === "report" || family === "insight"
        ? 6
        : family === "briefing"
          ? 7
          : 0;
  if (
    !expectedLength ||
    current.length !== expectedLength ||
    typeof server !== "string" ||
    typeof carId !== "number" ||
    !Number.isInteger(carId) ||
    previous[0] !== server ||
    previous[1] !== family ||
    previous[2] !== carId ||
    (current.at(-1) !== "en" && current.at(-1) !== "zh-CN") ||
    previous.at(-1) !== current.at(-1)
  )
    return false;
  return family !== "insight" || previous[3] === current[3];
}

export function attemptStorage(action: () => void): void {
  try {
    action();
  } catch {}
}
