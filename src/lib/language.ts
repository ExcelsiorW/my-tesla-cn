import messages from "./zh-CN.json";

export type Language = "en" | "zh-CN";
export type Translate = (key: string, ...values: (string | number)[]) => string;

export function resolveLanguage(
  preference: Language | "auto",
  acceptLanguage: string | null,
): Language {
  if (preference !== "auto") return preference;
  let language: Language = "en";
  let best = 0;
  for (const item of acceptLanguage?.split(",") ?? []) {
    const [tag, weight] = item
      .trim()
      .toLowerCase()
      .split(/\s*;\s*/);
    const quality =
      weight === undefined ? 1 : Number(weight.replace(/^q=/, ""));
    if (!(quality > best && quality <= 1)) continue;
    if (/^zh(?:-|$)/.test(tag)) language = "zh-CN";
    else if (/^en(?:-|$)/.test(tag)) language = "en";
    else continue;
    best = quality;
  }
  return language;
}

export function placeLanguage(
  preference: Language | "auto",
  request: Pick<Headers, "get">,
): Language {
  const app = request.get("x-my-tesla-language");
  if (app !== null) return app === "zh-CN" ? "zh-CN" : "en";
  const page =
    request.get("rsc") === "1" || request.get("accept")?.includes("text/html");
  return page
    ? resolveLanguage(preference, request.get("accept-language"))
    : "en";
}

const chinese: Readonly<Record<string, string>> = messages;

function translator(language: Language): Translate {
  return (key, ...values) => {
    const template =
      language === "zh-CN" && Object.hasOwn(chinese, key) ? chinese[key] : key;
    if (!values.length) return template;
    return template.replace(/\{(\d+)\}/g, (token, index) =>
      String(values[Number(index)] ?? token),
    );
  };
}

export const english = translator("en");
const simplifiedChinese = translator("zh-CN");

export function translations(language: Language): Translate {
  return language === "zh-CN" ? simplifiedChinese : english;
}
