import {
  commuteWindows,
  parseCommuteWindow,
} from "../../../shared/commute-window";
import type { CommutePage, CommuteSettings } from "@contract";
import { useState } from "react";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { useCommuteChange } from "@/api/queries";
import { Field } from "@/components/field";
import { Button } from "@/components/button";
import { ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { SegmentedControl } from "@/components/segmented-control";
import { SwitchRow } from "@/components/switch-row";
import { Text } from "@/components/text";
import { useT } from "@/i18n/provider";
import { targetHref } from "@/navigation/targets";
import { space } from "@/theme/tokens";

function ComparisonPeriod({
  comparison,
  setDays,
}: {
  comparison: NonNullable<CommutePage["comparison"]>;
  setDays: (days: number) => void;
}) {
  const t = useT();
  const [custom, setCustom] = useState<string | null>(null);
  const parsed = parseCommuteWindow(custom);
  const active =
    custom !== null || !commuteWindows.includes(comparison.days)
      ? "other"
      : String(comparison.days);
  return (
    <>
      <Text variant="strong">
        {t("Comparison period")} · {comparison.label}
      </Text>
      <SegmentedControl
        label={t("Comparison period (days)")}
        size="compact"
        value={active}
        items={[
          ...commuteWindows.map((n) => ({ id: String(n), label: String(n) })),
          { id: "other", label: t("Other") },
        ]}
        onChange={(id) => {
          if (id === "other")
            setCustom(custom === null ? String(comparison.days) : null);
          else {
            setCustom(null);
            setDays(Number(id));
          }
        }}
      />
      {custom !== null && (
        <>
          <Field
            label={t("Number of days (1–365)")}
            value={custom}
            onChangeText={setCustom}
            keyboardType="number-pad"
            selectTextOnFocus
          />
          <Button
            label={t("Apply")}
            disabled={parsed === null}
            onPress={() => {
              if (parsed !== null) {
                setCustom(null);
                setDays(parsed);
              }
            }}
          />
        </>
      )}
    </>
  );
}

export function CommuteReport({
  carId,
  page,
  setDays,
}: {
  carId: number;
  page: CommutePage;
  setDays: (days: number) => void;
}) {
  const t = useT();
  const router = useRouter();
  const change = useCommuteChange(carId);
  const { settings, routes, comparison, sections } = page;
  const [expanded, setExpanded] = useState(false);
  const primary = comparison?.primaryCount ?? sections.length;
  const extra = sections.length - primary;
  const [editing, setEditing] = useState(!settings);
  const [confirming, setConfirming] = useState(false);
  const [draft, setDraft] = useState<CommuteSettings>(
    settings ?? {
      driveId: routes[0]?.id ?? 0,
      days: [1, 2, 3, 4, 5],
      reserve: 10,
      variants: [],
    },
  );
  function save() {
    change.mutate(draft, {
      onSuccess: () => {
        setEditing(false);
        setConfirming(false);
      },
    });
  }
  return (
    <>
      {page.sampleNote && <Text variant="caption">{page.sampleNote}</Text>}
      <Text variant="caption">{page.updated}</Text>
      {comparison && !editing && !confirming && (
        <ComparisonPeriod comparison={comparison} setDays={setDays} />
      )}
      <Panel title={t("Frequent routes")}>
        {!routes.length ? (
          <Text>{t("No route with 3 drives or more in this period.")}</Text>
        ) : editing ? (
          <>
            <Text variant="caption">
              {t(
                "Choose the outbound route. Its reverse is counted separately.",
              )}
            </Text>
            {routes.map((route) => (
              <ListRow
                key={route.id}
                title={route.title}
                label={route.title}
                selected={route.id === draft.driveId}
                end={route.id === draft.driveId ? <Text>✓</Text> : null}
                onPress={() =>
                  setDraft({
                    ...draft,
                    driveId: route.id,
                    variants:
                      settings?.driveId === route.id ? settings.variants : [],
                  })
                }
              />
            ))}
            <Text variant="strong">{t("Commute days")}</Text>
            {[1, 2, 3, 4, 5, 6, 0].map((day) => (
              <SwitchRow
                key={day}
                label={page.weekdays[day]!}
                detail={null}
                disabled={change.isPending}
                value={draft.days.includes(day)}
                onChange={(on) =>
                  setDraft({
                    ...draft,
                    days: on
                      ? [...draft.days, day]
                      : draft.days.filter((d) => d !== day),
                  })
                }
              />
            ))}
            <Text variant="strong">{t("Battery reserve")}</Text>
            <SegmentedControl
              label={t("Battery reserve")}
              items={["0", "10", "20"].map((id) => ({ id, label: id + "%" }))}
              value={String(draft.reserve)}
              onChange={(id) => setDraft({ ...draft, reserve: Number(id) })}
            />
            {!draft.days.length && (
              <Text variant="caption">
                {t("Check the route and choose at least one day.")}
              </Text>
            )}
            <Button
              label={t(settings ? "Save commute" : "Set as commute")}
              busy={change.isPending}
              disabled={!draft.days.length}
              onPress={save}
            />
            {settings && (
              <Button
                label={t("Remove commute")}
                kind="secondary"
                disabled={change.isPending}
                onPress={() => change.mutate(null)}
              />
            )}
          </>
        ) : (
          <>
            <Text variant="strong">
              {routes.find((route) => route.id === settings?.driveId)?.title}
            </Text>
            <Text variant="caption">
              {settings?.days.map((day) => page.weekdays[day]).join(" · ")}
            </Text>
            <Button
              label={t("Change commute")}
              kind="secondary"
              onPress={() => {
                setEditing(true);
                setConfirming(false);
              }}
            />
            {page.drives.length > 0 && (
              <Button
                kind="secondary"
                label={t(confirming ? "Hide routes" : "Confirm routes")}
                onPress={() => setConfirming(!confirming)}
              />
            )}
          </>
        )}
        {change.isError && (
          <Text accessibilityRole="alert">
            {t("Could not save the commute. Try again.")}
          </Text>
        )}
      </Panel>
      {confirming && (
        <Panel title={t("Last 100 drives within 60 days")}>
          <Text variant="caption">
            {t(
              "Use A and B to mark different routes between the same places. Only confirmed drives are compared.",
            )}
          </Text>
          <Button
            label={t("Save route labels")}
            busy={change.isPending}
            onPress={save}
          />
          {page.drives.map((d) => (
            <View key={d.id} style={{ gap: space.sm }}>
              <ListRow
                title={d.title}
                label={d.label}
                onPress={() =>
                  router.push(
                    targetHref({ kind: "drive", id: d.id }, "insights"),
                  )
                }
              />
              <SegmentedControl
                label={d.label}
                items={[
                  { id: "none", label: t("Unassigned") },
                  { id: "A", label: "A" },
                  { id: "B", label: "B" },
                ]}
                value={
                  draft.variants.find((v) => v.id === d.id)?.route ?? "none"
                }
                onChange={(route) => {
                  const variants = draft.variants.filter((v) => v.id !== d.id);
                  if (route === "A" || route === "B")
                    variants.push({ id: d.id, route });
                  setDraft({ ...draft, variants });
                }}
              />
            </View>
          ))}
        </Panel>
      )}
      {sections
        .slice(0, expanded ? sections.length : primary)
        .map((section) => (
          <Panel key={section.title} title={section.title}>
            <Text variant="caption">{section.note}</Text>
            {section.rows.map((r, i) => (
              <ListRow
                key={i}
                title={r.title}
                subtitle={[r.value, r.detail].filter(Boolean).join(" · ")}
                label={r.label}
              />
            ))}
          </Panel>
        ))}
      {extra > 0 && (
        <Button
          kind="secondary"
          label={
            expanded
              ? t("Show fewer comparisons")
              : t("More comparisons ({0})", extra)
          }
          onPress={() => setExpanded(!expanded)}
        />
      )}
    </>
  );
}
