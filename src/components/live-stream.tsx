"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import {
  initialLiveStreamSnapshot,
  reduceLiveStream,
  type LiveStreamAction,
} from "./live-stream-machine";
import { useLiveStreamReporter } from "./live-stream-context";

const minimumGapMs = 2_000;

export function LiveStream({ carId }: { carId: number }) {
  const router = useRouter();
  const report = useLiveStreamReporter();

  useEffect(() => {
    let snapshot = initialLiveStreamSnapshot;
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (document.visibilityState !== "visible") return;
      last = Date.now();
      router.refresh();
    };
    const dispatch = (action: LiveStreamAction) => {
      const result = reduceLiveStream(snapshot, action);
      snapshot = result.snapshot;
      if (result.report !== null) report(carId, result.report);
      if (result.refresh) refresh();
    };
    dispatch({ type: "start" });
    const source = new EventSource(`/api/cars/${carId}/live`);
    const onOpen = () => dispatch({ type: "open" });
    const onStatus = (event: Event) =>
      dispatch({
        type: "status",
        data: (event as MessageEvent<string>).data,
      });
    const onChange = () => {
      if (timer) return;
      timer = setTimeout(
        refresh,
        Math.max(0, last + minimumGapMs - Date.now()),
      );
    };
    const onError = () => dispatch({ type: "error" });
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
      snapshot = reduceLiveStream(snapshot, { type: "stop" }).snapshot;
      report(carId, null);
    };
  }, [carId, report, router]);

  return null;
}
