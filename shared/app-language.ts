import messages from "./app-zh-CN.json";

export type AppLanguage = "en" | "zh-CN";

export function appLanguage(value: unknown): AppLanguage {
  return value === "zh-CN" ? "zh-CN" : "en";
}

export function appMessage(
  language: AppLanguage,
  key: string,
): string | undefined {
  const chinese: Readonly<Record<string, string>> = messages;
  return language === "zh-CN" && Object.hasOwn(chinese, key)
    ? chinese[key]
    : undefined;
}

export function appTranslate(
  language: AppLanguage,
  key: string,
  ...values: (string | number)[]
): string {
  const template = appMessage(language, key) ?? key;
  return template.replace(/\{(\d+)\}/g, (token, index: string) =>
    String(values[Number(index)] ?? token),
  );
}
