import { appTranslate, type AppLanguage } from "./i18n/language";

export function durationText(
  minutes: number,
  language: AppLanguage = "en",
): string {
  const rounded = Math.round(minutes);
  if (language === "zh-CN") {
    if (rounded < 60) return `${rounded} 分钟`;
    const hours = Math.floor(rounded / 60);
    const rest = rounded % 60;
    return `${hours}小时${rest ? `${rest}分` : ""}`;
  }
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const rest = rounded % 60;
  return rest
    ? `${hours} h ${String(rest).padStart(2, "0")} min`
    : `${hours} h`;
}

export function chargeLeftText(
  fullAt: string | null,
  now: Date,
  language: AppLanguage = "en",
): string | null {
  if (!fullAt) return null;
  const minutes = (new Date(fullAt).getTime() - now.getTime()) / 60_000;
  if (!Number.isFinite(minutes)) return null;
  return minutes < 1
    ? appTranslate(language, "Almost done")
    : appTranslate(language, "{0} left", durationText(minutes, language));
}
