import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useOtaReport } from "@/api/queries";
import { useCar } from "@/car/car-provider";
import { Block } from "@/components/blocks";
import { Panel } from "@/components/panel";
import { QueryView } from "@/components/query-view";
import { Screen } from "@/components/screen";
import { SegmentedControl } from "@/components/segmented-control";
import { Text } from "@/components/text";
import { useRefresh } from "@/hooks/use-refresh";
import { useT } from "@/i18n/provider";

export default function UpdateScreen() {
  const t = useT();
  const { car } = useCar();
  const { updateId } = useLocalSearchParams<{ updateId: string }>();
  const id = /^\d{1,9}$/.test(updateId ?? "") ? Number(updateId) : 0;
  const [days, setDays] = useState<7 | 14 | 30>(14);
  const report = useOtaReport(car.id, id, days);
  const refresh = useRefresh(report);
  return (
    <Screen refreshing={refresh.refreshing} onRefresh={refresh.onRefresh}>
      <Stack.Screen options={{ title: t("Compare update") }} />
      <SegmentedControl
        label={t("Comparison window")}
        size="compact"
        items={([7, 14, 30] as const).map((n) => ({
          id: String(n),
          label: t("{0} days", n),
        }))}
        value={String(days)}
        onChange={(next) => setDays(next === "7" ? 7 : next === "30" ? 30 : 14)}
      />
      <QueryView query={report}>
        {(page) => (
          <>
            <Text variant="heading" accessibilityRole="header">
              {page.title}
            </Text>
            <Text variant="label">
              {page.subtitle} · {page.updated}
            </Text>
            <Text variant="caption">{page.note}</Text>
            {page.panels.map((panel) => (
              <Panel key={panel.title} title={panel.title} note={panel.note}>
                {panel.blocks.map((block, index) => (
                  <Block key={index} block={block} stack="insights" />
                ))}
              </Panel>
            ))}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
