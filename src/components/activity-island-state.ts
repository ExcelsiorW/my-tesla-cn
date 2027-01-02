import type { RawIslandActivity } from "@/lib/live/island";

export type ActivityResponseAction =
  "ignore" | "empty" | "signed-out" | "skip" | "read";

export function activityResponseAction(input: {
  active: boolean;
  requestId: number;
  latestRequestId: number;
  status: number;
  ok: boolean;
}): ActivityResponseAction {
  if (!input.active || input.requestId !== input.latestRequestId) {
    return "ignore";
  }
  if (input.status === 401) return "signed-out";
  if (input.status === 204) return "empty";
  if (!input.ok) return "skip";
  return "read";
}

export type ActivitySource = {
  activity: RawIslandActivity | null;
  renderedAt: number;
};

export type ActivitySourceInput = {
  carId: number;
  renderedAt: number;
  generation: number;
  initialGeneration: number;
  initialActivity: RawIslandActivity | null;
  polled: (ActivitySource & { carId: number; generation: number }) | null;
  signedOut: boolean;
  mqttOffline: boolean;
};

export function activitySource(input: ActivitySourceInput): ActivitySource {
  if (input.signedOut || input.mqttOffline) {
    return { activity: null, renderedAt: input.renderedAt };
  }
  const polled = input.polled;
  if (
    polled &&
    polled.carId === input.carId &&
    polled.generation === input.generation
  ) {
    return { activity: polled.activity, renderedAt: polled.renderedAt };
  }
  if (input.generation === input.initialGeneration) {
    return { activity: input.initialActivity, renderedAt: input.renderedAt };
  }
  return { activity: null, renderedAt: input.renderedAt };
}
