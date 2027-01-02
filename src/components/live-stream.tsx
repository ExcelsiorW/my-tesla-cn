"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useLiveStreamReporter } from "./live-stream-context";

const minimumGapMs = 2_000;

export function LiveStream({ carId }: { carId: number }) {
  const router = useRouter();
  const report = useLiveStreamReporter();

  useEffect(() => {
    report(carId, "disconnected");
    const source = new EventSource(`/api/cars/${carId}/live`);
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dropped = false;
    const refresh = () => {
      timer = undefined;
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      router.refresh();
    };
    const onOpen = () => {
      if (!dropped) return;
      dropped = false;
      refresh();
    };
    const onStatus = (event: Event) => {
      try {
        const parsed: unknown = JSON.parse(
          (event as MessageEvent<string>).data,
        );
        if (
          parsed &&
          typeof parsed === "object" &&
          "connected" in parsed &&
          typeof parsed.connected === "boolean"
        ) {
          report(carId, parsed.connected ? "mqtt-live" : "sse-only");
        }
      } catch {}
    };
    const onChange = () => {
      if (timer) return;
      timer = setTimeout(
        refresh,
        Math.max(0, last + minimumGapMs - Date.now()),
      );
    };
    const onError = () => {
      dropped = true;
      report(carId, "disconnected");
    };
    source.addEventListener("open", onOpen);
    source.addEventListener("status", onStatus);
    source.addEventListener("change", onChange);
    source.addEventListener("error", onError);
    return () => {
      source.removeEventListener("open", onOpen);
      source.removeEventListener("status", onStatus);
      source.removeEventListener("change", onChange);
      source.removeEventListener("error", onError);
      source.close();
      clearTimeout(timer);
      report(carId, null);
    };
  }, [carId, report, router]);

  return null;
}
