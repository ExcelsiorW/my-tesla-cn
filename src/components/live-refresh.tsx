"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  liveRefreshRolloverDelay,
  startLiveRefresh,
} from "./live-refresh-policy";
import { useLiveStreamState } from "./live-stream-context";

export function LiveRefresh({
  carId,
  intervalMs = 30_000,
  rolloverAt = null,
}: {
  carId: number;
  intervalMs?: number;
  rolloverAt?: number | null;
}) {
  const router = useRouter();
  const state = useLiveStreamState(carId);

  useEffect(() => {
    return startLiveRefresh(intervalMs, state, {
      isVisible: () => document.visibilityState === "visible",
      setInterval: (callback, ms) => setInterval(callback, ms),
      clearInterval: (handle) =>
        clearInterval(handle as ReturnType<typeof setInterval>),
      addVisibilityListener: (callback) =>
        document.addEventListener("visibilitychange", callback),
      removeVisibilityListener: (callback) =>
        document.removeEventListener("visibilitychange", callback),
      refresh: () => router.refresh(),
    });
  }, [intervalMs, router, state]);

  useEffect(() => {
    const delay = liveRefreshRolloverDelay(rolloverAt, Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, delay);
    return () => clearTimeout(timer);
  }, [router, rolloverAt]);

  return null;
}
