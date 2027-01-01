import { english, type Translate } from "../language";
import type { Formatter } from "../format";
import { periods } from "../insights";
import type {
  AppBlock,
  AppChart,
  AppPanel,
  InsightPage,
  PeriodId,
} from "./contract";

const noRecord = "No record yet.";

export function panel(
  title: string,
  blocks: (AppBlock | null | false)[],
  note: string | null = null,
  t: Translate = english,
): AppPanel {
  const shown = blocks.filter((block): block is AppBlock => Boolean(block));
  return {
    title,
    note,
    blocks: shown.length ? shown : [{ kind: "note", text: t(noRecord) }],
  };
}

export function chartBlock(chart: AppChart | null): AppBlock | null {
  return chart ? { kind: "chart", chart } : null;
}

export function periodChoices(f?: Formatter): InsightPage["periods"] {
  return periods.map(({ id, label }) => ({
    id,
    label: f ? f.t(label) : label,
  }));
}

export function periodLabel(period: PeriodId, f?: Formatter): string {
  const label = periods.find((entry) => entry.id === period)?.label ?? "";
  const t = f?.t ?? english;
  return period === "all" ? t("All records") : t("Last {0}", t(label));
}
