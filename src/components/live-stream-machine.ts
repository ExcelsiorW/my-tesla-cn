import type { LiveStreamState } from "./live-stream-context";

export type LiveStreamSnapshot = {
  state: LiveStreamState;
  mqtt: boolean | null;
  dropped: boolean;
};

export type LiveStreamAction =
  | { type: "start" }
  | { type: "open" }
  | { type: "status"; data: string }
  | { type: "error" }
  | { type: "stop" };

export type LiveStreamTransition = {
  snapshot: LiveStreamSnapshot;
  report: LiveStreamState | null;
  refresh: boolean;
};

export const initialLiveStreamSnapshot: LiveStreamSnapshot = {
  state: "disconnected",
  mqtt: null,
  dropped: false,
};

export function parseMqttStatus(data: string): boolean | null {
  try {
    const parsed: unknown = JSON.parse(data);
    if (
      parsed &&
      typeof parsed === "object" &&
      "connected" in parsed &&
      typeof parsed.connected === "boolean"
    ) {
      return parsed.connected;
    }
  } catch {}
  return null;
}

export function reduceLiveStream(
  snapshot: LiveStreamSnapshot,
  action: LiveStreamAction,
): LiveStreamTransition {
  switch (action.type) {
    case "start":
      return {
        snapshot: initialLiveStreamSnapshot,
        report: "disconnected",
        refresh: false,
      };
    case "open":
      if (!snapshot.dropped) {
        return { snapshot, report: null, refresh: false };
      }
      return {
        snapshot: { ...snapshot, mqtt: null, dropped: false },
        report: null,
        refresh: true,
      };
    case "status": {
      const connected = parseMqttStatus(action.data);
      if (connected === null) {
        return { snapshot, report: null, refresh: false };
      }
      const state: LiveStreamState = connected ? "mqtt-live" : "sse-only";
      return {
        snapshot: { ...snapshot, state, mqtt: connected },
        report: state,
        refresh: connected && snapshot.mqtt === false,
      };
    }
    case "error":
      return {
        snapshot: {
          ...snapshot,
          state: "disconnected",
          mqtt: null,
          dropped: true,
        },
        report: "disconnected",
        refresh: false,
      };
    case "stop":
      return {
        snapshot: {
          ...snapshot,
          state: "idle",
          mqtt: null,
          dropped: false,
        },
        report: null,
        refresh: false,
      };
  }
}
