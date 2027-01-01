import type { LiveValues } from "../live/topics";
import { liveView, type LiveStamps, type LiveView } from "../live/view";

export const carEvents = [
  {
    id: "charging-started",
    title: "Charging started",
    description: "The car starts to charge.",
  },
  {
    id: "charging-complete",
    title: "Charging complete",
    description: "The charge reaches the limit.",
  },
  {
    id: "charging-stopped",
    title: "Charging stopped",
    description: "A charge stops before the limit.",
  },
  {
    id: "left-unlocked",
    title: "Left unlocked",
    description: "The parked car stays unlocked for 10 minutes.",
  },
  {
    id: "update-available",
    title: "Software update",
    description: "A software update is ready to install.",
  },
  {
    id: "tire-warning",
    title: "Tire pressure",
    description: "The car warns about the pressure of a tire.",
  },
] as const;

export type CarEventId = (typeof carEvents)[number]["id"];

export type CarAlert = {
  event: CarEventId;
  body: string;
  message?: { key: string; values: (string | number)[]; translate: number[] };
};

function alert(
  event: CarEventId,
  body: string,
  key: string,
  values: (string | number)[],
  translate: number[] = [],
): CarAlert {
  return { event, body, message: { key, values, translate } };
}

export type CarWatch = {
  view: LiveView;
  firstSeen: number;
  unlockedSince: number | null;
  unlockedSent: boolean;
};

export type ConnectedWatch = CarWatch & { connection: AbortSignal };

export function checkAlerts(
  carId: number,
  previous: ConnectedWatch | undefined,
  feed: {
    connection: AbortSignal | null;
    values: LiveValues;
    stamps: LiveStamps;
  } | null,
  now: number,
): { watch: ConnectedWatch; alerts: CarAlert[] } | null {
  const connection = feed?.connection;
  if (!feed || !connection || connection.aborted) return null;
  const current = previous?.connection === connection ? previous : null;
  if (!current && !Object.keys(feed.values).length) return null;
  const car = feed.values.display_name?.trim() || `Car ${carId}`;
  const { watch, alerts } = watchStep(
    car,
    current,
    liveView(feed.values, feed.stamps, now),
    now,
  );
  return { watch: { ...watch, connection }, alerts };
}

export const settleMs = 5_000;
export const unlockedAlertMs = 10 * 60_000;

const carEventIds = new Set<string>(carEvents.map((event) => event.id));

export function isCarEventId(value: unknown): value is CarEventId {
  return typeof value === "string" && carEventIds.has(value);
}

export function eventTitle(event: CarEventId): string {
  return carEvents.find((entry) => entry.id === event)?.title ?? event;
}

function parkedUnlocked(view: LiveView): boolean {
  return (
    view.locked === false && view.userPresent !== true && view.driving === null
  );
}

function limitText(view: LiveView): string {
  const limit = view.charging.limitPercent;
  return limit === null ? "the limit" : `${Math.round(limit)}%`;
}

function changes(car: string, before: LiveView, after: LiveView): CarAlert[] {
  const alerts: CarAlert[] = [];
  const was = before.charging.state;
  const now = after.charging.state;
  if (was !== null && was !== "Charging" && now === "Charging") {
    alerts.push(
      alert(
        "charging-started",
        `${car} charges to ${limitText(after)}.`,
        "{0} charges to {1}.",
        [car, limitText(after)],
        [1],
      ),
    );
  }
  if (was === "Charging" && now === "Complete") {
    alerts.push(
      alert(
        "charging-complete",
        `${car} reached ${limitText(after)}.`,
        "{0} reached {1}.",
        [car, limitText(after)],
        [1],
      ),
    );
  }
  if (
    was === "Charging" &&
    now !== null &&
    now !== "Charging" &&
    now !== "Complete"
  ) {
    alerts.push(
      alert(
        "charging-stopped",
        `${car} stopped charging before ${limitText(after)}.`,
        "{0} stopped charging before {1}.",
        [car, limitText(after)],
        [1],
      ),
    );
  }
  if (
    before.software.updateAvailable === false &&
    after.software.updateAvailable === true
  ) {
    const version = after.software.updateVersion;
    alerts.push(
      version
        ? alert(
            "update-available",
            `${car} can install ${version}.`,
            "{0} can install {1}.",
            [car, version],
          )
        : alert(
            "update-available",
            `${car} can install a software update.`,
            "{0} can install a software update.",
            [car],
          ),
    );
  }
  for (const tire of after.tireWarnings) {
    if (!before.tireWarnings.includes(tire)) {
      alerts.push(
        alert(
          "tire-warning",
          `${car} warns about the ${tire} tire.`,
          "{0} warns about the {1} tire.",
          [car, tire],
          [1],
        ),
      );
    }
  }
  return alerts;
}

export function watchStep(
  car: string,
  watch: CarWatch | null,
  view: LiveView,
  now: number,
): { watch: CarWatch; alerts: CarAlert[] } {
  const unlocked = parkedUnlocked(view);
  if (!watch) {
    return {
      watch: {
        view,
        firstSeen: now,
        unlockedSince: unlocked ? now : null,
        unlockedSent: false,
      },
      alerts: [],
    };
  }
  const settled = now - watch.firstSeen >= settleMs;
  const alerts = settled ? changes(car, watch.view, view) : [];
  const unlockedSince = unlocked ? (watch.unlockedSince ?? now) : null;
  let unlockedSent = unlocked && watch.unlockedSent;
  if (
    settled &&
    unlockedSince !== null &&
    !unlockedSent &&
    now - unlockedSince >= unlockedAlertMs
  ) {
    unlockedSent = true;
    const minutes = Math.round((now - unlockedSince) / 60_000);
    alerts.push(
      alert(
        "left-unlocked",
        `${car} has been unlocked for ${minutes} minutes.`,
        "{0} has been unlocked for {1} minutes.",
        [car, minutes],
      ),
    );
  }
  return {
    watch: { view, firstSeen: watch.firstSeen, unlockedSince, unlockedSent },
    alerts,
  };
}
