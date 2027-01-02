import "server-only";
import { demoLiveValues } from "@/lib/demo/live";
import { isDemoMode } from "@/lib/demo/mode";
import {
  mqttConnected,
  mqttValues,
  watchMqtt,
  watchMqttStatus,
} from "./subscriber";
import { liveView, type LiveView } from "./view";

export type LiveFeed = {
  connected: boolean;
  hasValues: boolean;
  view: LiveView;
};

export async function getLive(carId: number): Promise<LiveFeed | null> {
  const feed = isDemoMode()
    ? { connected: true, values: demoLiveValues(carId), stamps: {} }
    : await mqttValues(carId);
  if (!feed) return null;
  return {
    connected: feed.connected,
    hasValues: Object.keys(feed.values).length > 0,
    view: liveView(feed.values, feed.stamps),
  };
}

export function watchLive(
  carId: number,
  listener: () => void,
  status?: (connected: boolean) => void,
): (() => void) | null {
  if (isDemoMode()) return null;
  const unwatch = watchMqtt(carId, listener);
  if (!unwatch) return null;
  const unwatchStatus = status ? watchMqttStatus(status) : null;
  return () => {
    unwatch();
    unwatchStatus?.();
  };
}

export function liveConnected(): boolean {
  if (isDemoMode()) return false;
  return mqttConnected() ?? false;
}
