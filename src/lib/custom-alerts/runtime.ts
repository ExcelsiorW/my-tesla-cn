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
import {
  createHistoricalEventCache,
  historicalEvents,
  type HistoricalEventCache,
} from "./data";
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

const parkingCheckIntervalMs = 2 * minute;
const commuteCheckIntervalMs = 5 * minute;
const realtimeCheckIntervalMs = minute;

export function ruleCheckIntervalMs(kind: OwnedAlertRule["kind"]): number {
  if (kind === "parking") return parkingCheckIntervalMs;
  if (kind === "commute") return commuteCheckIntervalMs;
  return realtimeCheckIntervalMs;
}

export type RuleCheckState = {
  signature: string;
  lastStartedAt: number | null;
  failed: boolean;
};

export function ruleCheckDue(
  state: RuleCheckState | undefined,
  rule: OwnedAlertRule,
  options: { nowMs: number; pending: boolean; dirty: boolean },
): boolean {
  if (!state || state.signature !== JSON.stringify(rule)) return true;
  if (
    state.lastStartedAt === null ||
    state.failed ||
    options.pending ||
    options.dirty
  )
    return true;
  return options.nowMs - state.lastStartedAt >= ruleCheckIntervalMs(rule.kind);
}

export function errorSummary(error: unknown): string {
  if (!(error instanceof Error)) return "Unknown error";
  const code = (error as NodeJS.ErrnoException).code;
  return typeof code === "string" &&
    /^(?:[0-9A-Z]{5}|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|CONNECT_TIMEOUT)$/.test(
      code,
    )
    ? `${error.name} (${code})`
    : error.name;
}

export type CustomAlertDeps = {
  now: () => Date;
  readStore: typeof readAlertStore;
  changeStore: typeof changeAlertStore;
  readDevices: typeof readDevices;
  readUserPreferences: typeof readUserPreferences;
  authStore: typeof authStore;
  pushEnabled: typeof pushEnabled;
  deliver: typeof deliver;
  mqttConnectionStatus: typeof mqttConnectionStatus;
  mqttValues: typeof mqttValues;
  watchFeed: typeof watchFeed;
  watchBattery: typeof watchBattery;
  historicalEvents: typeof historicalEvents;
  createHistoricalCache: () => HistoricalEventCache;
  nativeChargeCovered: typeof nativeChargeCovered;
  readTimeZone: typeof readTimeZone;
  setInterval: (handler: () => void, ms: number) => { unref?: () => unknown };
};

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

export function createCustomAlertLoop(deps: CustomAlertDeps) {
  const watches = new Map<number, ChargeWatch>();
  const charging = new Map<number, AlertEvent>();
  const batteries = new Map<
    number,
    { value: string; connection: AbortSignal }
  >();
  const ruleStates = new Map<string, RuleCheckState>();
  let running = false;
  let rerunPending = false;
  let previousDisconnect: number | null | undefined;
  let dirtyVersion = 0;
  let handledVersion = 0;

  const observe = async (carId: number) => {
    const feed = await deps.mqttValues(carId);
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

  deps.watchFeed((carId) => {
    dirtyVersion += 1;
    void observe(carId).catch(() => undefined);
  });
  deps.watchBattery((carId, value, connection) => {
    dirtyVersion += 1;
    if (connection && !connection.aborted)
      batteries.set(carId, { value, connection });
    else batteries.delete(carId);
    void observe(carId).catch(() => undefined);
  });

  const zoneOf = (
    userId: string,
    zones: Map<string, Promise<string | null>>,
  ) => {
    let entry = zones.get(userId);
    if (!entry) {
      entry = (async () => {
        const user = deps.authStore().userById(userId);
        if (!user) return null;
        const saved =
          (await deps.readUserPreferences(user.email.toLowerCase())) ??
          (await deps.readUserPreferences("owner"));
        return resolveTimeZone(
          parsePreferences(saved),
          deps.readTimeZone(process.env),
        );
      })();
      zones.set(userId, entry);
    }
    return entry;
  };

  const activeDevicesOf = (
    userId: string,
    nowMs: number,
    registrations: Awaited<ReturnType<typeof readDevices>>,
    cache: Map<string, Promise<Set<string>>>,
  ) => {
    let entry = cache.get(userId);
    if (!entry) {
      entry = Promise.resolve(
        new Set(
          deps
            .authStore()
            .listSessions(userId, nowMs)
            .filter(
              (session) =>
                session.status === "active" &&
                session.kind === "device" &&
                ["ios", "android", "phone"].includes(session.platform ?? ""),
            )
            .filter((session) =>
              registrations.some(
                (device) => device.sessionId === session.id && device.custom,
              ),
            )
            .map((session) => session.id),
        ),
      );
      cache.set(userId, entry);
    }
    return entry;
  };

  const run = async (): Promise<void> => {
    if (running) {
      rerunPending = true;
      return;
    }
    running = true;
    try {
      const now = deps.now();
      const nowMs = now.getTime();
      const versionAtStart = dirtyVersion;
      const dirty = versionAtStart > handledVersion;
      const snapshot = await deps.readStore();
      const registrations = await deps.readDevices();
      const status = await deps.mqttConnectionStatus();
      const tickCache = deps.createHistoricalCache();
      const zones = new Map<string, Promise<string | null>>();
      const activeByUser = new Map<string, Promise<Set<string>>>();
      let disconnectedAt = status.disconnectedAt;
      if (
        snapshot.disconnectedAt !== null ||
        snapshot.rules.some(
          (rule) => rule.enabled && rule.kind === "connection",
        )
      ) {
        await deps.changeStore((store) => {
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
        const ruleKey = `${rule.userId}:${rule.id}:${rule.carId}`;
        const signature = JSON.stringify(rule);
        const pending = snapshot.history.some(
          (item) =>
            item.userId === rule.userId &&
            item.ruleId === rule.id &&
            item.status === "pending",
        );
        if (!rule.enabled && !pending) continue;
        if (
          !ruleCheckDue(ruleStates.get(ruleKey), rule, {
            nowMs,
            pending,
            dirty,
          })
        )
          continue;
        ruleStates.set(ruleKey, {
          signature,
          lastStartedAt: nowMs,
          failed: false,
        });
        try {
          const timeZone = await zoneOf(rule.userId, zones);
          if (!timeZone) continue;
          const active = await activeDevicesOf(
            rule.userId,
            nowMs,
            registrations,
            activeByUser,
          );
          let candidates: AlertEvent[] = [];
          let completedKeys: ReadonlySet<string> | undefined;
          if (
            rule.enabled &&
            (rule.kind === "parking" || rule.kind === "commute")
          ) {
            const result = await deps.historicalEvents(
              rule,
              rule.userId,
              now,
              timeZone,
              false,
              tickCache,
            );
            candidates = [...result.active, ...result.completed];
            completedKeys = new Set(result.completed.map((event) => event.key));
          } else if (rule.kind === "charging") {
            const event = charging.get(rule.carId);
            if (event) candidates = [event];
          } else if (
            rule.kind === "connection" &&
            disconnectedAt !== null &&
            nowMs - disconnectedAt >= 15 * minute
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
          await deps.changeStore((store) => {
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
                !deps.nativeChargeCovered(
                  item.carId,
                  item.deviceId,
                  item.occurredAt,
                )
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
                const latest = await deps.historicalEvents(
                  rule,
                  rule.userId,
                  deps.now(),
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
                (await deps.mqttConnectionStatus()).disconnectedAt !==
                  status.disconnectedAt
              )
                outcome = "recovered";
              const current = await deps.readStore();
              const currentRule = current.rules.find(
                (entry) =>
                  entry.id === rule.id &&
                  entry.userId === rule.userId &&
                  entry.carId === rule.carId,
              );
              const devices = await deps.readDevices();
              const device = devices.find(
                (entry) => entry.sessionId === item.deviceId && entry.custom,
              );
              if (
                !stillSelected(currentRule, rule, item) ||
                !device ||
                !deps.authStore().sessionActive(item.deviceId, Date.now())
              )
                outcome = "recovered";
              else if (
                outcome !== "recovered" &&
                item.kind === "charging" &&
                deps.nativeChargeCovered(
                  item.carId,
                  item.deviceId,
                  item.occurredAt,
                )
              )
                outcome = "covered";
              else if (outcome !== "recovered") {
                let accepted = false;
                await deps.deliver(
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
            await deps.changeStore((store) => {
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
                  ? { sentAt: deps.now().toISOString() }
                  : {}),
              };
            });
          }
        } catch (error) {
          const current = ruleStates.get(ruleKey);
          ruleStates.set(ruleKey, {
            signature,
            lastStartedAt: current?.lastStartedAt ?? nowMs,
            failed: true,
          });
          console.error("Custom alert rule check failed:", errorSummary(error));
        }
      }
      handledVersion = Math.max(handledVersion, versionAtStart);
    } catch (error) {
      console.error("Custom alert check failed:", errorSummary(error));
    } finally {
      running = false;
      if (rerunPending) {
        rerunPending = false;
        void run();
      }
    }
  };

  return {
    run,
    start() {
      void run();
      const timer = deps.setInterval(() => void run(), minute);
      timer.unref?.();
      return timer;
    },
  };
}

function defaultDeps(): CustomAlertDeps {
  return {
    now: () => new Date(),
    readStore: readAlertStore,
    changeStore: changeAlertStore,
    readDevices,
    readUserPreferences,
    authStore,
    pushEnabled,
    deliver,
    mqttConnectionStatus,
    mqttValues,
    watchFeed,
    watchBattery,
    historicalEvents,
    createHistoricalCache: createHistoricalEventCache,
    nativeChargeCovered,
    readTimeZone,
    setInterval: (handler, ms) => setInterval(handler, ms),
  };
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
  createCustomAlertLoop(defaultDeps()).start();
}
