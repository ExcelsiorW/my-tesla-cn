"use client";

import { useEffect, useState } from "react";
import { useLanguage, useT } from "@/components/language-provider";
import type {
  CustomAlertKind,
  CustomAlertPreview,
  CustomAlertRule,
  CustomAlertsPage,
} from "@/lib/app/contract";

const kinds: { id: CustomAlertKind; label: string }[] = [
  { id: "parking", label: "Parked drain" },
  { id: "commute", label: "Commute energy" },
  { id: "charging", label: "Charging stops early" },
  { id: "connection", label: "Live data disconnects" },
];

function fresh(carId: number): CustomAlertRule {
  return {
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
}

const input = "min-h-10 rounded bg-background px-3 text-sm";
const button =
  "min-h-10 rounded bg-background px-3 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring";

function RuleForm({
  initial,
  devices,
  busy,
  onSave,
  onDelete,
  onPreview,
}: {
  initial: CustomAlertRule;
  devices: CustomAlertsPage["devices"];
  busy: boolean;
  onSave: (rule: CustomAlertRule) => void;
  onDelete?: (id: string) => void;
  onPreview: (rule: CustomAlertRule) => void;
}) {
  const t = useT();
  const [rule, setRule] = useState(initial);
  const update = (patch: Partial<CustomAlertRule>) =>
    setRule((value) => ({ ...value, ...patch }));
  return (
    <div className="space-y-3 border-t border-border py-5 first:border-0">
      <label className="grid gap-1 text-sm">
        {t("Rule type")}
        <select
          className={input}
          value={rule.kind}
          onChange={(event) =>
            update({ kind: event.target.value as CustomAlertKind })
          }
        >
          {kinds.map((kind) => (
            <option value={kind.id} key={kind.id}>
              {t(kind.label)}
            </option>
          ))}
        </select>
      </label>
      {rule.kind === "parking" && (
        <>
          <label className="grid gap-1 text-sm">
            {t("Parking condition")}
            <select
              className={input}
              value={rule.parkingMode}
              onChange={(event) =>
                update({
                  parkingMode: event.target
                    .value as CustomAlertRule["parkingMode"],
                })
              }
            >
              <option value="historical">
                {t("Above this car’s usual level")}
              </option>
              <option value="threshold">{t("Custom threshold")}</option>
            </select>
          </label>
          {rule.parkingMode === "threshold" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-sm">
                {t("Minimum parking hours")}
                <input
                  className={input}
                  type="number"
                  min="6"
                  max="168"
                  step="0.5"
                  value={rule.parkingHours}
                  onChange={(event) =>
                    update({ parkingHours: Number(event.target.value) })
                  }
                />
              </label>
              <label className="grid gap-1 text-sm">
                {t("Minimum battery loss (percentage points)")}
                <input
                  className={input}
                  type="number"
                  min="0.1"
                  max="100"
                  step="0.1"
                  value={rule.parkingLoss}
                  onChange={(event) =>
                    update({ parkingLoss: Number(event.target.value) })
                  }
                />
              </label>
            </div>
          )}
        </>
      )}
      {rule.kind === "commute" && (
        <p className="text-sm text-muted-foreground">
          {t(
            "Three trips in one direction must each exceed the earlier median by 30%; at least 10 earlier trips are needed.",
          )}
        </p>
      )}
      {rule.kind === "charging" && (
        <p className="text-sm text-muted-foreground">
          {t(
            "Charging must remain stopped for 5 minutes while connected and at least 10 percentage points below the target.",
          )}
        </p>
      )}
      {rule.kind === "connection" && (
        <p className="text-sm text-muted-foreground">
          {t("The server must be disconnected from MQTT for 15 minutes.")}
        </p>
      )}
      <fieldset className="space-y-2 text-sm">
        <legend className="font-medium">{t("Phones to notify")}</legend>
        {devices.length ? (
          devices.map((device) => (
            <label key={device.id} className="flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={rule.deviceIds.includes(device.id)}
                onChange={(event) =>
                  update({
                    deviceIds: event.target.checked
                      ? [...rule.deviceIds, device.id]
                      : rule.deviceIds.filter((id) => id !== device.id),
                  })
                }
              />
              {device.name}{" "}
              {!device.registered &&
                `· ${t("Notifications unavailable on this phone")}`}
            </label>
          ))
        ) : (
          <p>{t("Pair a phone and allow notifications to receive alerts.")}</p>
        )}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">
          {t("Quiet hours start")}
          <input
            className={input}
            type="time"
            value={rule.quietStart ?? ""}
            onChange={(event) =>
              update({ quietStart: event.target.value || null })
            }
          />
        </label>
        <label className="grid gap-1 text-sm">
          {t("Quiet hours end")}
          <input
            className={input}
            type="time"
            value={rule.quietEnd ?? ""}
            onChange={(event) =>
              update({ quietEnd: event.target.value || null })
            }
          />
        </label>
        <label className="grid gap-1 text-sm">
          {t("Cooldown (minutes)")}
          <input
            className={input}
            type="number"
            min="0"
            max="10080"
            step="1"
            value={rule.cooldownMinutes}
            onChange={(event) =>
              update({ cooldownMinutes: Number(event.target.value) })
            }
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(
          "Leave both quiet hours empty to turn them off. Times use your account time zone.",
        )}
      </p>
      {rule.id && (
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={rule.enabled}
            onChange={(event) => update({ enabled: event.target.checked })}
          />
          {t("Enable this rule")}
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => onSave(rule)}>
          {t("Save rule")}
        </button>
        {(rule.kind === "parking" || rule.kind === "commute") && (
          <button
            className={button}
            disabled={busy}
            onClick={() => onPreview(rule)}
          >
            {t("Preview last 30 days")}
          </button>
        )}
        {onDelete && (
          <button
            className={button}
            disabled={busy}
            onClick={() => onDelete(rule.id)}
          >
            {t("Delete rule")}
          </button>
        )}
      </div>
    </div>
  );
}

export function CustomAlerts({ carId }: { carId: number }) {
  const t = useT();
  const language = useLanguage();
  const [page, setPage] = useState<CustomAlertsPage | null>(null);
  const [preview, setPreview] = useState<CustomAlertPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [draft] = useState(() => fresh(carId));
  const url = `/api/app/cars/${carId}/alerts`;
  useEffect(() => {
    let live = true;
    fetch(url, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : Promise.reject()))
      .then((value) => {
        if (live) setPage(value);
      })
      .catch(() => {
        if (live) setError(t("Could not load alert rules."));
      });
    return () => {
      live = false;
    };
  }, [url, t]);
  async function action(
    method: "POST" | "DELETE",
    body: unknown,
    isPreview = false,
  ) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error();
      const value = await response.json();
      if (isPreview) setPreview(value);
      else {
        setPage(value);
        setCreating(false);
        setPreview(null);
      }
    } catch {
      setError(
        t(
          "Could not save or preview this rule. Check the values and paired phones.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  if (!page) return <p className="py-5 text-sm">{error || t("Loading")}</p>;
  return (
    <div className="py-2">
      {page.reason && (
        <p className="py-3 text-sm text-muted-foreground">
          {t(
            page.reason === "demo"
              ? "Demo mode cannot send or save custom alerts."
              : "Custom alerts need the MQTT feed.",
          )}
        </p>
      )}
      <p className="py-2 text-sm text-muted-foreground">
        {t("New rules are off. Preview does not send a notification.")}{" "}
        {page.timeZone}
      </p>
      {page.rules.map((rule) => (
        <RuleForm
          key={`${rule.id}:${JSON.stringify(rule)}`}
          initial={rule}
          devices={page.devices}
          busy={busy}
          onSave={(rule) => void action("POST", { action: "save", rule })}
          onDelete={(id) => void action("DELETE", { id })}
          onPreview={(rule) =>
            void action("POST", { action: "preview", rule }, true)
          }
        />
      ))}
      {creating ? (
        <RuleForm
          initial={draft}
          devices={page.devices}
          busy={busy}
          onSave={(rule) => void action("POST", { action: "save", rule })}
          onPreview={(rule) =>
            void action("POST", { action: "preview", rule }, true)
          }
        />
      ) : (
        <button className={button} onClick={() => setCreating(true)}>
          {t("New rule")}
        </button>
      )}
      {error && (
        <p role="alert" className="py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      {preview && (
        <div className="space-y-2 py-4">
          <h3 className="font-medium">{t("Preview last 30 days")}</h3>
          <p className="text-sm">
            {t(
              "{0} records · estimated {1} notifications · {2} samples",
              preview.events.length,
              preview.notifications,
              preview.sampleCount,
            )}
          </p>
          {preview.insufficient && (
            <p className="text-sm">
              {t("More comparable records are needed.")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {t(
              "Preview counts exclude deferred alerts without evidence that the condition continued after quiet hours.",
            )}
          </p>
          {preview.events.map((event) => (
            <p className="text-sm" key={event.key}>
              {new Date(event.occurredAt).toLocaleString(language, {
                timeZone: page.timeZone,
              })}{" "}
              · {event.detail}
            </p>
          ))}
        </div>
      )}
      <div className="space-y-2 border-t border-border py-4">
        <h3 className="font-medium">{t("Alert history")}</h3>
        {page.history.length === 0 && (
          <p className="text-sm">{t("No alerts yet.")}</p>
        )}
        {page.history.map((event, index) => (
          <p
            className="text-sm"
            key={`${event.ruleId}:${event.deviceId}:${event.key}:${index}`}
          >
            {t(
              kinds.find((kind) => kind.id === event.kind)?.label ?? event.kind,
            )}{" "}
            · {t(event.status)} ·{" "}
            {t(
              "Occurred {0} · detected {1}",
              new Date(event.occurredAt).toLocaleString(language, {
                timeZone: page.timeZone,
              }),
              new Date(event.detectedAt).toLocaleString(language, {
                timeZone: page.timeZone,
              }),
            )}{" "}
            · {event.detail}{" "}
            {event.day && (
              <a
                className="underline"
                href={`/cars/${carId}/timeline?day=${event.day}`}
              >
                {t("View record")}
              </a>
            )}
          </p>
        ))}
      </div>
    </div>
  );
}
