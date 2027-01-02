"use client";

import { useT } from "@/components/language-provider";

import { Download, Gauge, PlugZap } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ChargeCountdown } from "@/components/charge-countdown";
import {
  activityResponseAction,
  activitySource,
} from "@/components/activity-island-state";
import { useLiveStreamStatus } from "@/components/live-stream-context";
import {
  formatIslandActivity,
  type RawIslandActivity,
  type SerializedIslandActivity,
} from "@/lib/live/island";
import type { Preferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

const widths: Record<SerializedIslandActivity["key"], number> = {
  driving: 184,
  charging: 236,
  software: 244,
};

const icons = { driving: Gauge, charging: PlugZap, software: Download };

const valueTone = {
  normal: "text-white/70",
  active: "text-white/70",
  charge: "text-charge",
  warning: "text-warning",
};

const spring = { type: "spring", duration: 0.5, bounce: 0.28 } as const;
const ease = [0.23, 1, 0.32, 1] as const;
const minimumRefreshMs = 30_000;

type ActivityResponse = {
  activity: RawIslandActivity | null;
  renderedAt: number;
};

type PolledActivity = ActivityResponse & {
  carId: number;
  generation: number;
};

function ProgressRing({ percent }: { percent: number }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden className="size-5 -rotate-90">
      <circle
        cx="10"
        cy="10"
        r="8.5"
        className="fill-none stroke-white/20"
        strokeWidth="2"
      />
      <circle
        cx="10"
        cy="10"
        r="8.5"
        pathLength={100}
        strokeDasharray="100"
        strokeDashoffset={100 - percent}
        strokeLinecap="round"
        strokeWidth="2"
        className="fill-none stroke-primary transition-[stroke-dashoffset] duration-(--duration) ease-(--ease-tesla)"
      />
    </svg>
  );
}

function Content({
  activity,
  renderedAt,
}: {
  activity: SerializedIslandActivity;
  renderedAt: number;
}) {
  const Icon = icons[activity.key];
  const countdown = activity.fullAtMs !== null && (
    <ChargeCountdown fullAt={activity.fullAtMs} renderedAt={renderedAt} />
  );
  return (
    <>
      <span className="relative grid size-5 shrink-0 place-items-center">
        {activity.progress !== null && (
          <ProgressRing percent={activity.progress} />
        )}
        <Icon
          aria-hidden
          className={cn(
            activity.progress === null ? "size-4" : "absolute size-2.5",
            activity.tone === "charge" ? "text-charge" : "text-primary",
          )}
        />
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium">
        {activity.title}
      </span>
      {(countdown || activity.value) && (
        <span
          className={cn("shrink-0 text-sm tabular", valueTone[activity.tone])}
        >
          {countdown || activity.value}
        </span>
      )}
    </>
  );
}

export function ActivityIsland({
  carId,
  initialActivity,
  distance,
  numberStyle,
  liveEnabled,
  refreshMs,
  href,
  renderedAt,
}: {
  carId: number;
  initialActivity: RawIslandActivity | null;
  distance: Preferences["distance"];
  numberStyle: Preferences["numberStyle"];
  liveEnabled: boolean;
  refreshMs: number | null;
  href: string;
  renderedAt: number;
}) {
  const t = useT();
  const { state: streamState, generation } = useLiveStreamStatus(carId);
  const mqttOffline = streamState === "sse-only";
  const [initialGeneration] = useState(generation);
  const [polled, setPolled] = useState<PolledActivity | null>(null);
  const [signedOut, setSignedOut] = useState(false);

  useEffect(() => {
    if (
      !liveEnabled ||
      refreshMs === null ||
      refreshMs <= 0 ||
      signedOut ||
      mqttOffline
    ) {
      return;
    }
    const period = Math.max(refreshMs, minimumRefreshMs);
    let active = true;
    let sequence = 0;
    let controller: AbortController | null = null;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      controller?.abort();
      const current = new AbortController();
      controller = current;
      const id = ++sequence;
      try {
        const response = await fetch(`/api/cars/${carId}/activity`, {
          signal: current.signal,
          cache: "no-store",
        });
        const action = activityResponseAction({
          active,
          requestId: id,
          latestRequestId: sequence,
          status: response.status,
          ok: response.ok,
        });
        if (action === "ignore" || action === "skip") return;
        if (action === "signed-out") {
          current.abort();
          setSignedOut(true);
          return;
        }
        if (action === "empty") {
          setPolled({
            carId,
            generation,
            activity: null,
            renderedAt: Date.now(),
          });
          return;
        }
        const payload = (await response.json()) as ActivityResponse;
        if (!active || id !== sequence) return;
        setPolled({
          carId,
          generation,
          activity: payload.activity ?? null,
          renderedAt:
            typeof payload.renderedAt === "number"
              ? payload.renderedAt
              : Date.now(),
        });
      } catch {}
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    const timer = setInterval(() => void load(), period);
    document.addEventListener("visibilitychange", onVisibility);
    void load();
    return () => {
      active = false;
      sequence += 1;
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [carId, generation, liveEnabled, refreshMs, signedOut, mqttOffline]);

  const current = activitySource({
    carId,
    generation,
    initialGeneration,
    initialActivity,
    renderedAt,
    polled,
    signedOut,
    mqttOffline,
  });
  const activity = current.activity
    ? formatIslandActivity(current.activity, { distance, numberStyle, t })
    : null;

  const label =
    activity && [activity.title, activity.value].filter(Boolean).join(", ");

  return (
    <div className="flex justify-center px-5 has-[[data-slot=activity-island]]:pb-2">
      <AnimatePresence>
        {activity && (
          <motion.div
            key="island"
            data-slot="activity-island"
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={spring}
            whileHover={{ scale: 1.03 }}
            whileTap={{ scale: 0.96 }}
            style={{
              width: widths[activity.key],
              height: 36,
              borderRadius: 9999,
            }}
            className="relative max-w-full overflow-hidden bg-black text-white scheme-dark shadow-[0_10px_30px_rgb(0_0_0/0.22)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_10px_30px_rgb(0_0_0/0.5)]"
          >
            <AnimatePresence initial={false} mode="popLayout">
              <motion.div
                key={activity.key}
                layout
                transition={spring}
                className="absolute inset-0"
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{
                  opacity: 1,
                  scale: 1,
                  transition: { duration: 0.22, ease, delay: 0.08 },
                }}
                exit={{
                  opacity: 0,
                  scale: 0.94,
                  transition: { duration: 0.12 },
                }}
              >
                <Link
                  href={href}
                  aria-label={t(
                    "{0}. Open the live status",
                    label ?? activity.title,
                  )}
                  className="flex size-full items-center gap-2.5 rounded-[inherit] px-3 outline-none"
                >
                  <Content
                    activity={activity}
                    renderedAt={current.renderedAt}
                  />
                </Link>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
