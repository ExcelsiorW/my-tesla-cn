"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type LiveStreamState = "disconnected" | "sse-only" | "mqtt-live";

type LiveStreamStore = {
  states: Readonly<Record<number, LiveStreamState>>;
  report: (carId: number, state: LiveStreamState | null) => void;
};

const LiveStreamContext = createContext<LiveStreamStore>({
  states: {},
  report: () => {},
});

export function LiveStreamProvider({ children }: { children: ReactNode }) {
  const [states, setStates] = useState<Record<number, LiveStreamState>>({});
  const report = useCallback((carId: number, state: LiveStreamState | null) => {
    setStates((current) => {
      if (state === null) {
        if (!(carId in current)) return current;
        const next = { ...current };
        delete next[carId];
        return next;
      }
      if (current[carId] === state) return current;
      return { ...current, [carId]: state };
    });
  }, []);
  const value = useMemo(() => ({ states, report }), [states, report]);
  return <LiveStreamContext value={value}>{children}</LiveStreamContext>;
}

export function useLiveStreamState(carId: number): LiveStreamState {
  return useContext(LiveStreamContext).states[carId] ?? "disconnected";
}

export function useLiveStreamReporter() {
  return useContext(LiveStreamContext).report;
}
