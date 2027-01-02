"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type LiveStreamState =
  "idle" | "disconnected" | "sse-only" | "mqtt-live";

export type LiveStreamStatus = {
  state: LiveStreamState;
  generation: number;
};

type LiveStreamStore = {
  entries: Readonly<Record<number, LiveStreamStatus>>;
  report: (carId: number, state: LiveStreamState | null) => void;
};

const idleStatus: LiveStreamStatus = { state: "idle", generation: 0 };

const LiveStreamContext = createContext<LiveStreamStore>({
  entries: {},
  report: () => {},
});

export function LiveStreamProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Record<number, LiveStreamStatus>>({});
  const report = useCallback((carId: number, state: LiveStreamState | null) => {
    setEntries((current) => {
      if (state === null) {
        if (!(carId in current)) return current;
        const next = { ...current };
        delete next[carId];
        return next;
      }
      const previous = current[carId];
      if (previous?.state === state) return current;
      const flips = Boolean(
        previous && (state === "sse-only" || previous.state === "sse-only"),
      );
      return {
        ...current,
        [carId]: {
          state,
          generation: (previous?.generation ?? 0) + (flips ? 1 : 0),
        },
      };
    });
  }, []);
  const value = useMemo(() => ({ entries, report }), [entries, report]);
  return <LiveStreamContext value={value}>{children}</LiveStreamContext>;
}

export function useLiveStreamStatus(carId: number): LiveStreamStatus {
  return useContext(LiveStreamContext).entries[carId] ?? idleStatus;
}

export function useLiveStreamState(carId: number): LiveStreamState {
  return useLiveStreamStatus(carId).state;
}

export function useLiveStreamReporter() {
  return useContext(LiveStreamContext).report;
}
