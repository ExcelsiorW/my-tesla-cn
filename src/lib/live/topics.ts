import { livePayload, liveViewTopics } from "./view";
import type { LiveValues } from "./types";

export type { LiveValues } from "./types";

export type LiveTopic = { carId: number; key: string; refreshOnly: boolean };

const refreshTopics = new Set([
  "latitude",
  "longitude",
  "battery_level",
  "usable_battery_level",
  "rated_battery_range_km",
  "ideal_battery_range_km",
  "odometer",
  "outside_temp",
  "charge_energy_added",
  "charger_voltage",
  "charger_actual_current",
  "charger_phases",
  "fast_charger_present",
  "fast_charger_brand",
  "fast_charger_type",
  "conn_charge_cable",
  "battery_heater",
  "battery_heater_on",
]);
const maxCarId = 32_767;
const maxPayloadBytes = 16 * 1024;
const maxRouteBytes = 256 * 1024;

function carsPrefix(namespace: string | null): string {
  return namespace ? `teslamate/${namespace}/cars/` : "teslamate/cars/";
}

export function topicFilter(namespace: string | null): string {
  return `${carsPrefix(namespace)}+/+`;
}

export function parseTopic(
  topic: string,
  namespace: string | null,
  payloadBytes: number,
): LiveTopic | null {
  const prefix = carsPrefix(namespace);
  if (!topic.startsWith(prefix)) return null;
  const [id, key, extra] = topic.slice(prefix.length).split("/", 3);
  if (extra !== undefined || !key || !/^[1-9]\d{0,4}$/.test(id)) return null;
  const carId = Number(id);
  if (carId > maxCarId) return null;
  if (payloadBytes > (key === "active_route" ? maxRouteBytes : maxPayloadBytes))
    return null;
  if (key === "display_name" || liveViewTopics.has(key)) {
    return { carId, key, refreshOnly: false };
  }
  return refreshTopics.has(key) ? { carId, key, refreshOnly: true } : null;
}

export function withMessage(
  values: LiveValues,
  key: string,
  payload: string,
): LiveValues {
  if (payload === "") {
    if (!(key in values)) return values;
    const next = { ...values };
    delete next[key];
    return next;
  }
  const value = livePayload(key, payload);
  if (values[key] === value) return values;
  return { ...values, [key]: value };
}
