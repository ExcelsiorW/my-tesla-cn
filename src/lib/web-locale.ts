import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { resolveLanguage, translations } from "./language";
import { createFormatter } from "./format";
import { parsePreferences } from "./preferences";
import { baseline, getTimeZone, storedPreferences } from "./viewer";

export const getLanguage = cache(async () => {
  const { webLanguage } = parsePreferences(await storedPreferences());
  return resolveLanguage(
    webLanguage,
    webLanguage === "auto" ? (await headers()).get("accept-language") : null,
  );
});

export async function getT() {
  return translations(await getLanguage());
}

export const webDefaults = cache(async () => {
  const [defaults, language] = await Promise.all([baseline(), getLanguage()]);
  return language === "zh-CN"
    ? { ...defaults, dateOrder: "month-day" as const }
    : defaults;
});

export const getWebPreferences = cache(async () => {
  const [stored, defaults] = await Promise.all([
    storedPreferences(),
    webDefaults(),
  ]);
  return parsePreferences(stored, defaults);
});

export const getWebFormatter = cache(async () => {
  const [settings, timeZone, language] = await Promise.all([
    getWebPreferences(),
    getTimeZone(),
    getLanguage(),
  ]);
  return createFormatter(settings, timeZone, language);
});
