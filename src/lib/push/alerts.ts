import "server-only";
import { isDemoMode } from "../demo/mode";
import { readMqttConfig } from "../live/config";
import { mqttValues, watchFeed } from "../live/subscriber";
import { deliverBatches } from "./delivery";
import {
  activeSessions,
  readDevices,
  readRegistrations,
  removeDevices,
} from "./device-store";
import {
  alertMessages,
  type PushDevice,
  type PushMessage,
  type PushTicket,
} from "./devices";
import { checkAlerts, type CarAlert, type ConnectedWatch } from "./events";
import { recordNativeCharge } from "./native-delivery";

const expoPushUrl = "https://exp.host/--/api/v2/push/send";
const tickMs = 60_000;
const alertsKey = Symbol.for("my-tesla.push-alerts");

type AlertsStore = typeof globalThis & { [alertsKey]?: boolean };

export function pushEnabled(): boolean {
  return !isDemoMode() && readMqttConfig(process.env) !== null;
}

async function send(
  messages: PushMessage[],
): Promise<PushTicket[] | undefined> {
  const accessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
  const response = await fetch(expoPushUrl, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(messages),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`the Expo push service answered ${response.status}`);
  }
  const { data } = (await response.json()) as { data?: PushTicket[] };
  return data;
}

export function deliver(
  messages: PushMessage[],
  devices: PushDevice[],
  connection?: AbortSignal,
  onAccepted?: (message: PushMessage) => void,
): Promise<boolean> {
  return deliverBatches(messages, devices, {
    connection,
    onAccepted,
    activeSessions,
    readRegistrations,
    send,
    removeDevices,
  });
}

function logError(error: unknown): void {
  console.error(
    `Push: ${error instanceof Error ? error.message : String(error)}`,
  );
}

async function sendAlerts(
  carId: number,
  alerts: CarAlert[],
  connection: AbortSignal,
): Promise<void> {
  try {
    const signedIn = await readDevices();
    await deliver(
      alertMessages(signedIn, carId, alerts),
      signedIn,
      connection,
      (message) => {
        const device = signedIn.find((entry) => entry.token === message.to);
        if (message.data.event === "charging-stopped" && device?.sessionId)
          recordNativeCharge(carId, device.sessionId, Date.now());
      },
    );
  } catch (error) {
    logError(error);
  }
}

function canStart(): boolean {
  try {
    return pushEnabled();
  } catch (error) {
    logError(error);
    return false;
  }
}

export function startPushAlerts(): void {
  const store = globalThis as AlertsStore;
  if (store[alertsKey] || !canStart()) return;
  store[alertsKey] = true;
  const watches = new Map<number, ConnectedWatch>();
  const check = async (carId: number) => {
    const feed = await mqttValues(carId);
    const step = checkAlerts(carId, watches.get(carId), feed, Date.now());
    if (!step) {
      watches.delete(carId);
      return;
    }
    const { watch, alerts } = step;
    watches.set(carId, watch);
    if (alerts.length) await sendAlerts(carId, alerts, watch.connection);
  };
  const run = (carId: number) => void check(carId).catch(logError);
  watchFeed(run);
  setInterval(() => watches.forEach((_, carId) => run(carId)), tickMs).unref();
}
