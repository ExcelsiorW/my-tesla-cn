import "server-only";
import { authStore } from "../auth/session";
import { parsePreferences, resolveTimeZone } from "../preferences";
import { readUserPreferences } from "../preferences-store";
import { readTimeZone } from "../time-zone";
import {
  mqttConnectionStatus,
  mqttValues,
  watchBattery,
  watchFeed,
} from "../live/subscriber";
import { deliver, pushEnabled } from "../push/alerts";
import { readDevices } from "../push/device-store";
import { nativeChargeCovered } from "../push/native-delivery";
import { chargeStep, type ChargeWatch } from "./charging";
import { outageStart } from "./connection";
import { alertMessage } from "./notification";
import { historicalEvents } from "./data";
import {
  advanceAlerts,
  type EngineHistory,
  type OwnedAlertRule,
} from "./engine";
import { changeAlertStore, readAlertStore } from "./store";
import type { AlertEvent } from "./model";

const key = Symbol.for("my-tesla.custom-alerts");
type Global = typeof globalThis & { [key]?: boolean };
const minute = 60_000;

async function zone(userId: string): Promise<string | null> {
  const user = authStore().userById(userId);
  if (!user) return null;
  const saved =
    (await readUserPreferences(user.email.toLowerCase())) ??
    (await readUserPreferences("owner"));
  return resolveTimeZone(parsePreferences(saved), readTimeZone(process.env));
}

function stillSelected(
  rule: OwnedAlertRule | undefined,
  original: OwnedAlertRule,
  item: EngineHistory,
) {
  return Boolean(
    rule?.enabled &&
    rule.userId === original.userId &&
    rule.carId === original.carId &&
    rule.deviceIds.includes(item.deviceId) &&
    JSON.stringify(rule) === JSON.stringify(original),
  );
}

export function startCustomAlerts(): void {
  const global = globalThis as Global;
  if (global[key]) return;
  try {
    if (!pushEnabled()) return;
  } catch {
    console.error("Custom alerts need a valid MQTT configuration.");
    return;
  }
  global[key] = true;
  const watches = new Map<number, ChargeWatch>();
  const charging = new Map<number, AlertEvent>();
  const batteries = new Map<
    number,
    { value: string; connection: AbortSignal }
  >();
  let running = false;
  let previousDisconnect: number | null | undefined;
  const observe = async (carId: number) => {
    const feed = await mqttValues(carId);
    const battery = batteries.get(carId);
    if (battery && battery.connection !== feed?.connection)
      batteries.delete(carId);
    const values =
      battery && battery.connection === feed?.connection
        ? { ...(feed?.values ?? {}), battery_level: battery.value }
        : (feed?.values ?? {});
    const step = chargeStep(
      watches.get(carId),
      feed?.connection ?? null,
      values,
      Date.now(),
    );
    if (step.watch) watches.set(carId, step.watch);
    else watches.delete(carId);
    if (step.event) charging.set(carId, step.event);
    else charging.delete(carId);
  };
  watchFeed((carId) => void observe(carId).catch(() => undefined));
  watchBattery((carId, value, connection) => {
    if (connection && !connection.aborted)
      batteries.set(carId, { value, connection });
    else batteries.delete(carId);
    void observe(carId).catch(() => undefined);
  });
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      const snapshot = await readAlertStore();
      const registrations = await readDevices();
      const status = await mqttConnectionStatus();
      let disconnectedAt = status.disconnectedAt;
      if (
        snapshot.disconnectedAt !== null ||
        snapshot.rules.some(
          (rule) => rule.enabled && rule.kind === "connection",
        )
      ) {
        await changeAlertStore((store) => {
          disconnectedAt = outageStart(
            store.disconnectedAt,
            status.disconnectedAt,
            previousDisconnect,
          );
          if (disconnectedAt === store.disconnectedAt) return false;
          store.disconnectedAt = disconnectedAt;
        });
      }
      previousDisconnect = status.disconnectedAt;
      for (const carId of new Set(
        snapshot.rules
          .filter((rule) => rule.enabled && rule.kind === "charging")
          .map((rule) => rule.carId),
      ))
        await observe(carId);
      for (const rule of snapshot.rules) {
        try {
          if (
            !rule.enabled &&
            !snapshot.history.some(
              (item) =>
                item.userId === rule.userId &&
                item.ruleId === rule.id &&
                item.status === "pending",
            )
          )
            continue;
          const timeZone = await zone(rule.userId);
          if (!timeZone) continue;
          const sessions = authStore()
            .listSessions(rule.userId, now.getTime())
            .filter(
              (session) =>
                session.status === "active" &&
                session.kind === "device" &&
                ["ios", "android", "phone"].includes(session.platform ?? ""),
            );
          const active = new Set(
            sessions
              .filter((session) =>
                registrations.some(
                  (device) => device.sessionId === session.id && device.custom,
                ),
              )
              .map((session) => session.id),
          );
          let candidates: AlertEvent[] = [];
          let completedKeys: ReadonlySet<string> | undefined;
          if (
            rule.enabled &&
            (rule.kind === "parking" || rule.kind === "commute")
          ) {
            const result = await historicalEvents(
              rule,
              rule.userId,
              now,
              timeZone,
            );
            candidates = [...result.active, ...result.completed];
            completedKeys = new Set(result.completed.map((event) => event.key));
          } else if (rule.kind === "charging") {
            const event = charging.get(rule.carId);
            if (event) candidates = [event];
          } else if (
            rule.kind === "connection" &&
            disconnectedAt !== null &&
            now.getTime() - disconnectedAt >= 15 * minute
          ) {
            candidates = [
              {
                key: `connection:${disconnectedAt}`,
                kind: "connection",
                occurredAt: new Date(
                  disconnectedAt + 15 * minute,
                ).toISOString(),
                detectedAt: now.toISOString(),
                detail: "",
                day: null,
                driveId: null,
              },
            ];
          }
          let send: EngineHistory[] = [];
          await changeAlertStore((store) => {
            const current = store.rules.find(
              (entry) =>
                entry.id === rule.id &&
                entry.userId === rule.userId &&
                entry.carId === rule.carId,
            );
            if (!current || JSON.stringify(current) !== JSON.stringify(rule))
              return false;
            const step = advanceAlerts(
              current,
              candidates,
              store.history,
              now,
              timeZone,
              active,
              completedKeys,
            );
            let covered = false;
            store.history = step.history.map((item) => {
              if (
                current.kind !== "charging" ||
                item.userId !== current.userId ||
                item.ruleId !== current.id ||
                item.status !== "pending" ||
                !nativeChargeCovered(item.carId, item.deviceId, item.occurredAt)
              )
                return item;
              covered = true;
              return { ...item, status: "covered", sentAt: now.toISOString() };
            });
            send = step.send;
            if (!step.changed && !covered) return false;
          });
          for (const item of send) {
            let outcome: "sent" | "failed" | "covered" | "recovered" = "failed";
            try {
              if (item.kind === "parking" || item.kind === "commute") {
                const latest = await historicalEvents(
                  rule,
                  rule.userId,
                  new Date(),
                  timeZone,
                );
                if (
                  !latest.active.some((event) => event.key === item.key) &&
                  !(
                    completedKeys?.has(item.key) &&
                    latest.completed.some((event) => event.key === item.key)
                  )
                )
                  outcome = "recovered";
              } else if (
                item.kind === "charging" &&
                charging.get(item.carId)?.key !== item.key
              )
                outcome = "recovered";
              else if (
                item.kind === "connection" &&
                (await mqttConnectionStatus()).disconnectedAt !==
                  status.disconnectedAt
              )
                outcome = "recovered";
              const current = await readAlertStore();
              const currentRule = current.rules.find(
                (entry) =>
                  entry.id === rule.id &&
                  entry.userId === rule.userId &&
                  entry.carId === rule.carId,
              );
              const devices = await readDevices();
              const device = devices.find(
                (entry) => entry.sessionId === item.deviceId && entry.custom,
              );
              if (
                !stillSelected(currentRule, rule, item) ||
                !device ||
                !authStore().sessionActive(item.deviceId, Date.now())
              )
                outcome = "recovered";
              else if (
                outcome !== "recovered" &&
                item.kind === "charging" &&
                nativeChargeCovered(item.carId, item.deviceId, item.occurredAt)
              )
                outcome = "covered";
              else if (outcome !== "recovered") {
                let accepted = false;
                await deliver(
                  [alertMessage(item, device, timeZone)],
                  [device],
                  undefined,
                  () => {
                    accepted = true;
                  },
                );
                outcome = accepted ? "sent" : "failed";
              }
            } catch {
              outcome = "failed";
            }
            await changeAlertStore((store) => {
              const index = store.history.findIndex(
                (entry) =>
                  entry.userId === item.userId &&
                  entry.ruleId === item.ruleId &&
                  entry.deviceId === item.deviceId &&
                  entry.key === item.key &&
                  entry.status === "attempting",
              );
              if (index < 0) return false;
              store.history[index] = {
                ...store.history[index],
                status: outcome,
                ...(["sent", "covered"].includes(outcome)
                  ? { sentAt: new Date().toISOString() }
                  : {}),
              };
            });
          }
        } catch {
          console.error("Custom alert rule check failed.");
        }
      }
    } catch {
      console.error("Custom alert check failed.");
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(() => void run(), minute).unref();
}
