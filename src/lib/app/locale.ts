import {
  appMessage,
  appTranslate,
  type AppLanguage,
} from "../../../shared/app-language";
import { translations } from "../language";
import { createFormatter, type FormatSettings } from "../format";

export function appTranslator(language: AppLanguage) {
  const fallback = translations(language);
  return (key: string, ...values: (string | number)[]) =>
    appMessage(language, key) === undefined
      ? fallback(key, ...values)
      : appTranslate(language, key, ...values);
}

export function appFormatter(
  settings: FormatSettings,
  timeZone: string,
  language: AppLanguage,
) {
  const formatter = createFormatter(settings, timeZone, language);
  return {
    ...formatter,
    t: appTranslator(language),
  };
}
