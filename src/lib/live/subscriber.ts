import "server-only";
import mqtt, { type MqttClient } from "mqtt";
import { readMqttConfig, type MqttConfig } from "./config";
import {
  parseTopic,
  topicFilter,
  withMessage,
  type LiveValues,
} from "./topics";
import type { LiveStamps } from "./view";

type Listener = () => void;
type FeedListener = (carId: number) => void;
type StatusListener = (connected: boolean) => void;
type BatteryListener = (
  carId: number,
  value: string,
  connection: AbortSignal | null,
) => void;

type Feed = {
  client: MqttClient;
  connection: AbortController | null;
  values: Map<number, LiveValues>;
  stamps: Map<number, LiveStamps>;
  listeners: Map<number, Set<Listener>>;
  feedListeners: Set<FeedListener>;
  batteryListeners: Set<BatteryListener>;
  statusListeners: Set<StatusListener>;
  ready: Promise<void>;
  disconnectedAt: number | null;
};

const feedKey = Symbol.for("my-tesla.mqtt-feed");
const firstValuesTimeoutMs = 1_500;
const retainedSettleMs = 250;

type FeedStore = typeof globalThis & { [feedKey]?: Feed | null };

function startFeed(config: MqttConfig): Feed {
  const client = mqtt.connect(config.url, {
    username: config.username,
    password: config.password,
    clientId: `my-tesla-${crypto.randomUUID().slice(0, 8)}`,
    clean: true,
    reconnectPeriod: 5_000,
    connectTimeout: 10_000,
  });
  const feed: Feed = {
    client,
    connection: null,
    values: new Map(),
    stamps: new Map(),
    listeners: new Map(),
    feedListeners: new Set(),
    batteryListeners: new Set(),
    statusListeners: new Set(),
    ready: Promise.resolve(),
    disconnectedAt: Date.now(),
  };
  feed.ready = new Promise((resolve) => {
    setTimeout(resolve, firstValuesTimeoutMs);
    client.once("connect", () => {
      client.subscribe(topicFilter(config.namespace), { qos: 0 }, () => {
        setTimeout(resolve, retainedSettleMs);
      });
    });
  });
  client.on("connect", () => {
    feed.values.clear();
    feed.stamps.clear();
    feed.connection = new AbortController();
    feed.disconnectedAt = null;
    feed.statusListeners.forEach((listener) => listener(true));
  });
  client.on("close", () => {
    feed.connection?.abort();
    feed.connection = null;
    feed.disconnectedAt ??= Date.now();
    feed.statusListeners.forEach((listener) => listener(false));
  });
  client.on("error", (error) => {
    console.error(`MQTT: ${error.message}`);
  });
  client.on("message", (topic, payload) => {
    const parsed = parseTopic(topic, config.namespace, payload.byteLength);
    if (!parsed) return;
    const listeners = feed.listeners.get(parsed.carId);
    if (parsed.refreshOnly) {
      if (parsed.key === "battery_level")
        feed.batteryListeners.forEach((listener) =>
          listener(
            parsed.carId,
            payload.toString("utf8"),
            feed.connection?.signal ?? null,
          ),
        );
      listeners?.forEach((listener) => listener());
      return;
    }
    const current = feed.values.get(parsed.carId) ?? {};
    const next = withMessage(current, parsed.key, payload.toString("utf8"));
    if (next === current) return;
    feed.values.set(parsed.carId, next);
    feed.stamps.set(parsed.carId, {
      ...feed.stamps.get(parsed.carId),
      [parsed.key]: Date.now(),
    });
    listeners?.forEach((listener) => listener());
    feed.feedListeners.forEach((listener) => listener(parsed.carId));
  });
  return feed;
}

function currentFeed(): Feed | null {
  const store = globalThis as FeedStore;
  if (store[feedKey] === undefined) {
    const config = readMqttConfig(process.env);
    store[feedKey] = config ? startFeed(config) : null;
  }
  return store[feedKey];
}

export async function mqttValues(carId: number): Promise<{
  connected: boolean;
  connection: AbortSignal | null;
  values: LiveValues;
  stamps: LiveStamps;
} | null> {
  const feed = currentFeed();
  if (!feed) return null;
  await feed.ready;
  return {
    connected: feed.connection !== null,
    connection: feed.connection?.signal ?? null,
    values: feed.values.get(carId) ?? {},
    stamps: feed.stamps.get(carId) ?? {},
  };
}

export function watchMqtt(
  carId: number,
  listener: Listener,
): (() => void) | null {
  const feed = currentFeed();
  if (!feed) return null;
  const listeners = feed.listeners.get(carId) ?? new Set<Listener>();
  listeners.add(listener);
  feed.listeners.set(carId, listeners);
  return () => {
    if (listeners.delete(listener) && !listeners.size) {
      feed.listeners.delete(carId);
    }
  };
}

export function watchFeed(listener: FeedListener): void {
  currentFeed()?.feedListeners.add(listener);
}

export async function mqttConnectionStatus(): Promise<{
  disconnectedAt: number | null;
}> {
  const feed = currentFeed();
  if (!feed) return { disconnectedAt: null };
  await feed.ready;
  return { disconnectedAt: feed.disconnectedAt };
}

export function mqttConnected(): boolean | null {
  const feed = currentFeed();
  if (!feed) return null;
  return feed.connection !== null;
}

export function watchMqttStatus(listener: StatusListener): (() => void) | null {
  const feed = currentFeed();
  if (!feed) return null;
  feed.statusListeners.add(listener);
  return () => {
    feed.statusListeners.delete(listener);
  };
}

export function watchBattery(listener: BatteryListener): void {
  currentFeed()?.batteryListeners.add(listener);
}
