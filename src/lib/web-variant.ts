import { paintCode } from "./car-image";
import type { Formatter } from "./format";
import type { Translate } from "./language";
import type { Car } from "./queries";
import { modelName, variantLine } from "./vehicle";

export type WebVariant = { compact: string; full: string };

type Variant = Pick<
  Car,
  "model" | "marketingName" | "trimBadging" | "modelYear" | "exteriorColor"
>;

const paints = new Map([
  ["PPSW", "Pearl White"],
  ["PBCW", "Solid White"],
  ["PBSB", "Solid Black"],
  ["PMNG", "Midnight Silver"],
  ["PPSB", "Deep Blue"],
  ["PMMB", "Metallic Blue"],
  ["PPMR", "Red Multi-Coat"],
  ["PPSR", "Signature Red"],
  ["PMBL", "Obsidian Black"],
  ["PMSS", "Silver Metallic"],
  ["PMAB", "Metallic Brown"],
  ["PPTI", "Titanium Copper"],
  ["PMTG", "Dolphin Grey"],
  ["PMSG", "Metallic Green"],
  ["PN00", "Quicksilver"],
  ["PN01", "Stealth Grey"],
  ["PN02", "Lunar Silver"],
  ["PN03", "Starlight Gold"],
  ["PR00", "Midnight Cherry Red"],
  ["PR01", "Ultra Red"],
  ["PX02", "Diamond Black"],
  ["PB00", "Frost Blue"],
  ["PB01", "Glacier Blue"],
  ["PB02", "Marine Blue"],
  ["PDD", "Stainless Steel"],
]);

const trims = new Map<string, [name: string, suffix?: string]>([
  ["RWD", ["Rear-Wheel Drive", ""]],
  ["AWD", ["All-Wheel Drive"]],
  ["SR", ["Standard Range", ""]],
  ["SR+", ["Standard Range Plus", ""]],
  ["MR", ["Mid Range"]],
  ["LR", ["Long Range", "+"]],
  ["LR+", ["Long Range Plus"]],
  ["LRRWD", ["Long Range Rear-Wheel Drive", "+"]],
  ["LRAWD", ["Long Range All-Wheel Drive", "+"]],
  ["PERFORMANCE", ["Performance", "P"]],
  ["LRAWDPERFORMANCE", ["Performance All-Wheel Drive", "P"]],
  ["AWDPERFORMANCE", ["Performance All-Wheel Drive", "P"]],
  ["PERFORMANCEAWD", ["Performance All-Wheel Drive", "P"]],
]);

function trimKey(car: Variant, series: string): string {
  const name = (car.marketingName ?? "")
    .toUpperCase()
    .replace(/[\s_-]/g, "")
    .replace("REARWHEELDRIVE", "RWD")
    .replace("ALLWHEELDRIVE", "AWD")
    .replace("LONGRANGE", "LR")
    .replace("MIDRANGE", "MR")
    .replace("STANDARDRANGE", "SR")
    .replace("PLUS", "+");
  if (series !== "3" && series !== "Y") return name;
  const badge = car.trimBadging?.trim().toUpperCase();
  if (!name || name === "LR") {
    if (badge === "74") return "LRRWD";
    if (badge === "74D") return "LRAWD";
  }
  if (badge === "50" && series === "Y" && (!name || name === "SR"))
    return "RWD";
  if (name) return name;
  if (badge === "P74D") return "LRAWDPERFORMANCE";
  if (badge === "62" && series === "3") return "MR";
  if (badge === "50" && series === "3" && car.modelYear)
    return car.modelYear >= 2022 ? "RWD" : "SR+";
  return "";
}

function modelLabel(model: string | null, series: string, t: Translate) {
  if (series === "CYBERTRUCK") return t("Cybertruck");
  if (series === "YL" || series === "Y L") return "Model Y L";
  if (/^[3Y][+P]$/.test(series)) return modelName(series);
  if (["S", "3", "X", "Y"].includes(series)) return modelName(series);
  return model?.trim() || "Tesla";
}

function paintLabel(color: string | undefined, t: Translate) {
  if (!color) return "";
  const alias = /^[a-z0-9 _-]+$/i.test(color) ? paintCode(color) : undefined;
  const code = (alias ?? color).replace(/^\$/, "").toUpperCase();
  const paint = paints.get(code);
  return paint ? t(paint) : color;
}

export function webVariant(
  car: Variant,
  { language, t }: Pick<Formatter, "language" | "t">,
): WebVariant {
  if (language === "en") {
    const full = variantLine(car);
    return { compact: full, full };
  }
  const series =
    car.model
      ?.trim()
      .replace(/^model\s*/i, "")
      .toUpperCase() ?? "";
  const title = modelLabel(car.model, series, t);
  const [trim, suffix] = trims.get(trimKey(car, series)) ?? [];
  const full = [title, trim ? t(trim) : car.marketingName?.trim()]
    .filter(Boolean)
    .join(" ");
  const short =
    (series === "3" || series === "Y") && suffix !== undefined
      ? title + suffix
      : full;
  const paint = paintLabel(car.exteriorColor?.trim(), t);
  const withPaint = (text: string) =>
    paint ? [text, paint].join(" · ") : text;
  return { compact: withPaint(short), full: withPaint(full) };
}
