import type {
  CustomAlertsPage,
  CustomAlertRule,
  CustomAlertEvent,
  CustomAlertKind,
} from "@contract";
import { useState } from "react";
import { useRouter } from "expo-router";
import { useAlertAction } from "@/api/queries";
import { Button } from "@/components/button";
import { Field } from "@/components/field";
import { ListRow } from "@/components/list-row";
import { Panel } from "@/components/panel";
import { SwitchRow } from "@/components/switch-row";
import { Text } from "@/components/text";
import { useLanguage, useT } from "@/i18n/provider";
import { targetHref } from "@/navigation/targets";

const kinds: Record<CustomAlertKind, string> = {
  parking: "Parked drain",
  commute: "Commute energy",
  charging: "Charging stops early",
  connection: "Live data disconnects",
};
const conditions = {
  commute:
    "Three trips in one direction must each exceed the earlier median by 30%; at least 10 earlier trips are needed.",
  charging:
    "Charging must remain stopped for 5 minutes while connected and at least 10 percentage points below the target.",
  connection: "The server must be disconnected from MQTT for 15 minutes.",
};

function eventStamp(timeZone: string, language: string) {
  const formatter = new Intl.DateTimeFormat(language, {
    dateStyle: "short",
    timeStyle: "short",
    timeZone,
  });
  return (value: string) => formatter.format(new Date(value));
}

function AlertRecord({
  event,
  zone,
  status,
}: {
  event: CustomAlertEvent;
  zone: string;
  status?: string;
}) {
  const t = useT();
  const { language } = useLanguage();
  const router = useRouter();
  const stamp = eventStamp(zone, language);
  const title = [t(kinds[event.kind]), status].filter(Boolean).join(" · ");
  const detail = [
    event.detail,
    status
      ? t(
          "Occurred {0} · detected {1}",
          stamp(event.occurredAt),
          stamp(event.detectedAt),
        )
      : stamp(event.occurredAt),
  ]
    .filter(Boolean)
    .join(" · ");
  const target = event.driveId
    ? targetHref({ kind: "drive", id: event.driveId }, "drives")
    : event.day
      ? targetHref({ kind: "day", day: event.day }, "drives")
      : null;
  return (
    <ListRow
      title={title}
      subtitle={detail}
      label={[title, detail].join(", ")}
      onPress={
        target ? () => router.push(target, { withAnchor: true }) : undefined
      }
    />
  );
}

function RuleEditor({
  initial,
  page,
  close,
}: {
  initial: CustomAlertRule;
  page: CustomAlertsPage;
  close: () => void;
}) {
  const t = useT();
  const action = useAlertAction(initial.carId);
  const [rule, setRule] = useState(initial);
  const [hours, setHours] = useState(String(initial.parkingHours));
  const [loss, setLoss] = useState(String(initial.parkingLoss));
  const [cooldown, setCooldown] = useState(String(initial.cooldownMinutes));
  const [confirm, setConfirm] = useState(false);
  const busy = action.isPending;
  const preview = action.data && "events" in action.data ? action.data : null;
  function update(next: Partial<CustomAlertRule>) {
    action.reset();
    setRule({ ...rule, ...next });
    setConfirm(false);
  }
  function submit(mode: "preview" | "save") {
    const threshold =
      rule.kind === "parking" && rule.parkingMode === "threshold";
    const input = {
      ...rule,
      parkingHours: threshold
        ? Number(hours.replace(",", "."))
        : initial.parkingHours,
      parkingLoss: threshold
        ? Number(loss.replace(",", "."))
        : initial.parkingLoss,
      cooldownMinutes: cooldown.trim() ? Number(cooldown) : -1,
      deviceIds: rule.deviceIds.filter((id) =>
        page.devices.some((d) => d.id === id),
      ),
    };
    action.mutate(
      { action: mode, rule: input },
      {
        onSuccess: () => {
          if (mode === "save") close();
        },
      },
    );
  }
  return (
    <>
      <Panel title={t(rule.id ? "Edit rule" : "New rule")}>
        <Text variant="caption">{t("Rule type")}</Text>
        {(Object.keys(kinds) as CustomAlertKind[]).map((kind) => (
          <ListRow
            key={kind}
            title={t(kinds[kind])}
            label={t(kinds[kind])}
            disabled={busy}
            selected={kind === rule.kind}
            end={kind === rule.kind ? <Text>✓</Text> : null}
            onPress={() => update({ kind })}
          />
        ))}
        {rule.kind === "parking" ? (
          <>
            <SwitchRow
              label={t("Custom threshold")}
              value={rule.parkingMode === "threshold"}
              detail={
                rule.parkingMode === "historical"
                  ? t("Above this car’s usual level")
                  : null
              }
              disabled={busy}
              onChange={(on) =>
                update({ parkingMode: on ? "threshold" : "historical" })
              }
            />
            {rule.parkingMode === "threshold" && (
              <>
                <Field
                  label={t("Minimum parking hours")}
                  keyboardType="decimal-pad"
                  value={hours}
                  editable={!busy}
                  onChangeText={(v) => {
                    action.reset();
                    setHours(v);
                  }}
                />
                <Field
                  label={t("Minimum battery loss (percentage points)")}
                  keyboardType="decimal-pad"
                  value={loss}
                  editable={!busy}
                  onChangeText={(v) => {
                    action.reset();
                    setLoss(v);
                  }}
                />
              </>
            )}
          </>
        ) : (
          <Text variant="caption">{t(conditions[rule.kind])}</Text>
        )}
        <Text variant="strong">{t("Phones to notify")}</Text>
        {!page.devices.length && (
          <Text variant="caption">
            {t("Pair a phone and allow notifications to receive alerts.")}
          </Text>
        )}
        {page.devices.map((d) => (
          <SwitchRow
            key={d.id}
            label={d.name}
            detail={
              d.registered ? null : t("Notifications unavailable on this phone")
            }
            value={rule.deviceIds.includes(d.id)}
            disabled={busy}
            onChange={(on) =>
              update({
                deviceIds: on
                  ? [...rule.deviceIds, d.id]
                  : rule.deviceIds.filter((id) => id !== d.id),
              })
            }
          />
        ))}
        <Field
          label={t("Quiet hours start")}
          placeholder="22:00"
          maxLength={5}
          editable={!busy}
          value={rule.quietStart ?? ""}
          onChangeText={(v) => update({ quietStart: v || null })}
        />
        <Field
          label={t("Quiet hours end")}
          placeholder="07:00"
          maxLength={5}
          editable={!busy}
          value={rule.quietEnd ?? ""}
          onChangeText={(v) => update({ quietEnd: v || null })}
        />
        <Text variant="caption">
          {t(
            "Leave both quiet hours empty to turn them off. Times use your account time zone.",
          )}{" "}
          · {page.timeZone}
        </Text>
        <Field
          label={t("Cooldown (minutes)")}
          keyboardType="number-pad"
          value={cooldown}
          editable={!busy}
          onChangeText={(v) => {
            action.reset();
            setCooldown(v);
          }}
        />
        {rule.id ? (
          <SwitchRow
            label={t("Enable this rule")}
            detail={null}
            value={rule.enabled}
            disabled={busy || (!page.available && !rule.enabled)}
            onChange={(enabled) => update({ enabled })}
          />
        ) : null}
        {action.isError && (
          <Text tone="destructive" accessibilityRole="alert">
            {t(
              "Could not save or preview this rule. Check the values and paired phones.",
            )}
          </Text>
        )}
        {rule.kind === "parking" || rule.kind === "commute" ? (
          <Button
            label={t("Preview last 30 days")}
            disabled={busy}
            onPress={() => submit("preview")}
            kind="secondary"
          />
        ) : null}
        {preview && (
          <>
            <Text variant="strong">
              {t(
                "{0} records · estimated {1} notifications · {2} samples",
                preview.events.length,
                preview.notifications,
                preview.sampleCount,
              )}
            </Text>
            {preview.insufficient && (
              <Text variant="caption">
                {t("More comparable records are needed.")}
              </Text>
            )}
            {preview.events.map((event) => (
              <AlertRecord key={event.key} event={event} zone={page.timeZone} />
            ))}
          </>
        )}
        <Button
          label={t("Save rule")}
          busy={busy}
          disabled={
            page.reason === "demo" ||
            (rule.enabled &&
              !rule.deviceIds.some((id) =>
                page.devices.some((d) => d.id === id && d.registered),
              ))
          }
          onPress={() => submit("save")}
        />
        {!!rule.id && (
          <Button
            label={t(confirm ? "Confirm deletion" : "Delete rule")}
            disabled={busy}
            kind="secondary"
            onPress={() =>
              confirm
                ? action.mutate(
                    { action: "delete", id: rule.id },
                    { onSuccess: close },
                  )
                : setConfirm(true)
            }
          />
        )}
        <Button
          label={t("Cancel")}
          kind="secondary"
          disabled={busy}
          onPress={close}
        />
      </Panel>
    </>
  );
}

export function CustomAlerts({
  carId,
  page,
}: {
  carId: number;
  page: CustomAlertsPage;
}) {
  const t = useT();
  const [edit, setEdit] = useState<CustomAlertRule | null>(null);
  const fresh: CustomAlertRule = {
    id: "",
    carId,
    kind: "parking",
    enabled: false,
    enabledAt: null,
    deviceIds: [],
    quietStart: null,
    quietEnd: null,
    cooldownMinutes: 60,
    parkingMode: "historical",
    parkingHours: 12,
    parkingLoss: 3,
  };
  return (
    <>
      {page.reason && (
        <Text variant="caption">
          {t(
            page.reason === "demo"
              ? "Demo mode cannot send or save custom alerts."
              : "Custom alerts need the MQTT feed.",
          )}
        </Text>
      )}
      <Text variant="caption">
        {t("New rules are off. Preview does not send a notification.")}
      </Text>
      {edit ? (
        <RuleEditor initial={edit} page={page} close={() => setEdit(null)} />
      ) : (
        <>
          <Button label={t("New rule")} onPress={() => setEdit(fresh)} />
          {page.rules.length > 0 && (
            <Panel title={t("Custom alerts")}>
              {page.rules.map((rule) => {
                const title = t(kinds[rule.kind]);
                const detail = [
                  t(rule.enabled ? "Enabled" : "Disabled"),
                  rule.kind === "parking" && rule.parkingMode === "threshold"
                    ? t(
                        "{0} hours · {1} percentage points",
                        rule.parkingHours,
                        rule.parkingLoss,
                      )
                    : null,
                  ...page.devices
                    .filter((d) => rule.deviceIds.includes(d.id))
                    .map((d) => d.name),
                ]
                  .filter(Boolean)
                  .join(" · ");
                return (
                  <ListRow
                    key={rule.id}
                    title={title}
                    subtitle={detail}
                    label={title + ", " + detail}
                    onPress={() => setEdit(rule)}
                  />
                );
              })}
            </Panel>
          )}
        </>
      )}
      <Panel title={t("Alert history")}>
        {!page.history.length && (
          <Text variant="caption">{t("No alerts yet.")}</Text>
        )}
        {page.history.map((event, i) => (
          <AlertRecord
            key={i}
            event={event}
            zone={page.timeZone}
            status={[
              t(event.status),
              page.devices.find((d) => d.id === event.deviceId)?.name,
            ]
              .filter(Boolean)
              .join(" · ")}
          />
        ))}
      </Panel>
    </>
  );
}
