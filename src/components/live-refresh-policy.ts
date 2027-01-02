import type { LiveStreamState } from "./live-stream-context";

export const liveFallbackMinMs = 120_000;

export function liveRefreshEnabled(
  intervalMs: number | null,
): intervalMs is number {
  return typeof intervalMs === "number" && intervalMs > 0;
}

export function liveRefreshInterval(
  intervalMs: number,
  state: LiveStreamState,
): number | null {
  if (!liveRefreshEnabled(intervalMs)) return null;
  if (state === "mqtt-live") {
    return Math.max(intervalMs * 4, liveFallbackMinMs);
  }
  return intervalMs;
}

export function liveRefreshRolloverDelay(
  rolloverAt: number | null,
  now: number,
): number | null {
  if (rolloverAt === null) return null;
  const delay = rolloverAt - now;
  return delay > 0 ? delay : null;
}

export function refreshInterval(refresh: string): number | null {
  if (refresh === "off") return null;
  const seconds = Number(refresh);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null;
}

export function chargeRefreshInterval(
  inProgress: boolean,
  refresh: string,
): number | null {
  return inProgress ? refreshInterval(refresh) : null;
}

export function timelineRefreshSchedule(
  day: string,
  today: string,
  refresh: string,
  rolloverAt: number,
): { intervalMs: number; rolloverAt: number } | null {
  if (day !== today) return null;
  const intervalMs = refreshInterval(refresh);
  return intervalMs === null ? null : { intervalMs, rolloverAt };
}

export type LiveRefreshEnvironment = {
  isVisible: () => boolean;
  setInterval: (callback: () => void, ms: number) => unknown;
  clearInterval: (handle: unknown) => void;
  addVisibilityListener: (callback: () => void) => void;
  removeVisibilityListener: (callback: () => void) => void;
  refresh: () => void;
};

export function startLiveRefresh(
  intervalMs: number,
  state: LiveStreamState,
  env: LiveRefreshEnvironment,
): () => void {
  const period = liveRefreshInterval(intervalMs, state);
  if (period === null) return () => {};
  const tick = () => {
    if (env.isVisible()) env.refresh();
  };
  const timer = env.setInterval(tick, period);
  env.addVisibilityListener(tick);
  return () => {
    env.clearInterval(timer);
    env.removeVisibilityListener(tick);
  };
}
