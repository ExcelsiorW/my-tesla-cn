import type { BriefingCard, BriefingPeriod } from "@contract";
import { useState } from "react";
import { Alert, Share, Pressable, StyleSheet, View } from "react-native";
import { useBriefing } from "@/api/queries";
import { useCar } from "@/car/car-provider";
import { Button } from "@/components/button";
import { icons } from "@/components/icons";
import { Notice } from "@/components/notice";
import { Panel } from "@/components/panel";
import { QueryView } from "@/components/query-view";
import { Screen } from "@/components/screen";
import { SegmentedControl } from "@/components/segmented-control";
import { StatGrid } from "@/components/stat";
import { StepButton } from "@/components/step-button";
import { Text } from "@/components/text";
import { useRefresh } from "@/hooks/use-refresh";
import { useT } from "@/i18n/provider";
import { usePalette } from "@/theme/use-palette";
import { space } from "@/theme/tokens";

function Figures({ card }: { card: BriefingCard }) {
  return (
    <Panel title={card.title}>
      {card.metrics.length ? (
        <StatGrid
          stats={card.metrics.map(({ label, value, detail }) => ({
            label,
            value: { text: value, tone: null, note: null },
            detail,
          }))}
        />
      ) : null}
      {card.notes.map((note, index) =>
        card.warning && index === 0 ? (
          <Notice key={index} text={note} />
        ) : (
          <Text key={index} variant="label">
            {note}
          </Text>
        ),
      )}
    </Panel>
  );
}

export function BriefingScreen() {
  const { car } = useCar();
  const t = useT();
  const palette = usePalette();
  const [period, setPeriod] = useState<BriefingPeriod>("day");
  const [day, setDay] = useState<string | null>(null);
  const [reserve, setReserve] = useState("10");
  const query = useBriefing(car.id, period, day, reserve);
  const refresh = useRefresh(query);
  return (
    <Screen
      dimmed={query.isPlaceholderData}
      refreshing={refresh.refreshing}
      onRefresh={refresh.onRefresh}
    >
      <QueryView query={query}>
        {(page) => {
          const { controls, previous, next, report, forecast, parking } = page;
          const share = async () => {
            const message = [
              report.title,
              page.shareDates,
              ...report.metrics.map(({ label, value, detail }) =>
                [label, value, detail].filter(Boolean).join(" · "),
              ),
            ].join("\n");
            try {
              await Share.share({ message });
            } catch {
              Alert.alert(controls.share, t("Try again"));
            }
          };
          return (
            <>
              <SegmentedControl
                label={page.title}
                items={(["day", "week", "month"] as const).map((id) => ({
                  id,
                  label: controls[id],
                }))}
                value={period}
                onChange={(id) => {
                  setDay(null);
                  setPeriod(id);
                }}
              />
              <View style={styles.row}>
                <Text variant="strong" style={styles.date}>
                  {page.dates}
                </Text>
                <StepButton
                  icon={icons.chevronLeft}
                  label={controls.back}
                  onPress={
                    previous && !query.isPlaceholderData
                      ? () => setDay(previous)
                      : null
                  }
                />
                <StepButton
                  icon={icons.chevron}
                  label={controls.forward}
                  onPress={
                    next && !query.isPlaceholderData ? () => setDay(next) : null
                  }
                />
              </View>
              {next ? (
                <Button
                  kind="secondary"
                  label={controls.latest}
                  onPress={() => setDay(null)}
                />
              ) : null}
              <Figures card={report} />
              {report.metrics.length ? (
                <Button
                  kind="secondary"
                  disabled={query.isPlaceholderData || query.isError}
                  label={controls.share}
                  onPress={share}
                />
              ) : null}
              {page.days.length ? (
                <Panel title={controls.breakdown}>
                  {page.days.map((row) => (
                    <Pressable
                      disabled={query.isPlaceholderData}
                      key={row.day}
                      accessibilityRole="button"
                      accessibilityLabel={row.spokenLabel}
                      style={styles.day}
                      onPress={() => {
                        setDay(row.day);
                        setPeriod("day");
                      }}
                    >
                      <View style={styles.row}>
                        <Text variant="label" style={styles.date}>
                          {row.label}
                        </Text>
                        <Text variant="strong">{row.distance}</Text>
                      </View>
                      <View
                        style={[styles.bar, { backgroundColor: palette.muted }]}
                      >
                        <View
                          style={[
                            styles.bar,
                            {
                              backgroundColor: palette.chart1,
                              width: `${row.share * 100}%`,
                            },
                          ]}
                        />
                      </View>
                    </Pressable>
                  ))}
                </Panel>
              ) : null}
              {forecast ? <Figures card={forecast} /> : null}
              {forecast?.metrics.length ? (
                <View style={styles.reserve}>
                  <Text variant="label">{controls.reserve}</Text>
                  <SegmentedControl
                    label={controls.reserve}
                    value={reserve}
                    items={["0", "10", "20"].map((id) => ({
                      id,
                      label: `${id}%`,
                    }))}
                    onChange={setReserve}
                  />
                </View>
              ) : null}
              {parking ? <Figures card={parking} /> : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm },
  day: { minHeight: 48, justifyContent: "center", gap: space.sm },
  bar: { height: 6, borderRadius: 3 },
  date: { flex: 1 },
  reserve: { gap: space.sm },
});
