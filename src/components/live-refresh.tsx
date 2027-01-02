"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  liveRefreshInterval,
  liveRefreshRolloverDelay,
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
  const period = liveRefreshInterval(intervalMs, state);

  useEffect(() => {
    if (period === null) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(refresh, period);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, period]);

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
