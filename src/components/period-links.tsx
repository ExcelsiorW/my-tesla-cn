import { getT } from "@/lib/web-locale";
import { periods, type PeriodId } from "@/lib/insights";
import { SegmentedLinks } from "./segmented-links";

export async function PeriodLinks({
  base,
  active,
}: {
  base: string;
  active: PeriodId;
}) {
  const t = await getT();

  return (
    <SegmentedLinks
      label={t("Period")}
      active={active}
      items={periods.map((period) => ({
        id: period.id,
        label: t(period.label),
        href: `${base}?period=${period.id}`,
      }))}
    />
  );
}
