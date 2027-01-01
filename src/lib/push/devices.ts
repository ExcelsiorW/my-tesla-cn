import type { AppLanguage } from "../../../shared/app-language";
import { appTranslator } from "../app/locale";
import type { Session } from "../auth/store";
import {
  eventTitle,
  isCarEventId,
  type CarAlert,
  type CarEventId,
} from "./events";

export type PushDevice = {
  token: string;
  events: CarEventId[];
  updatedAt: string;
  sessionId: string | null;
  registrationId?: string;
  language?: AppLanguage;
  custom?: boolean;
};

export type PushMessage = {
  to: string;
  title: string;
  body: string;
  data: {
    event: CarEventId | "test" | "custom";
    carId: number | null;
    url: string;
    day?: string;
    driveId?: number;
  };
  sound: "default";
  priority: "high";
  channelId?: CarEventId | "custom";
};

export type PushTicket =
  | { status: "ok"; id: string }
  | { status: "error"; message: string; details?: { error?: string } };

const pushTokenPattern = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;

export function isPushToken(value: unknown): value is string {
  return typeof value === "string" && pushTokenPattern.test(value);
}

export function parseDevice(
  input: unknown,
  now: Date,
  sessionId: string | null = null,
): PushDevice | null {
  if (!input || typeof input !== "object") return null;
  const { token, events, language, custom } = input as Record<string, unknown>;
  if (!isPushToken(token) || !Array.isArray(events)) return null;
  if (!events.every(isCarEventId)) return null;
  return {
    token,
    events: [...new Set(events)],
    updatedAt: now.toISOString(),
    sessionId,
    ...(language === "zh-CN" ? { language: "zh-CN" as const } : {}),
    ...(custom === true ? { custom: true } : {}),
  };
}

export function parseDevices(input: unknown): PushDevice[] {
  if (!input || typeof input !== "object" || !("devices" in input)) return [];
  const { devices } = input;
  if (!Array.isArray(devices)) return [];
  return devices.flatMap((entry: unknown) => {
    const stored = entry as Partial<PushDevice> | null;
    const device = parseDevice(
      entry,
      new Date(0),
      typeof stored?.sessionId === "string" ? stored.sessionId : null,
    );
    if (!device) return [];
    if (typeof stored?.updatedAt === "string")
      device.updatedAt = stored.updatedAt;
    if (typeof stored?.registrationId === "string") {
      device.registrationId = stored.registrationId;
    }
    return [device];
  });
}

export function withDevice(
  devices: PushDevice[],
  session: Pick<Session, "id" | "kind" | "platform">,
  change: PushDevice | string,
): PushDevice[] | null {
  const token = typeof change === "string" ? change : change.token;
  if (
    devices.some(
      (entry) => entry.token === token && entry.sessionId !== session.id,
    )
  ) {
    return null;
  }
  const replacePhone =
    typeof change !== "string" &&
    (change.events.length > 0 || change.custom === true) &&
    session.kind === "device" &&
    ["ios", "android", "phone"].includes(session.platform ?? "");
  const others = devices.filter(
    (entry) =>
      entry.token !== token &&
      (!replacePhone || entry.sessionId !== session.id),
  );
  if (typeof change === "string" || (!change.events.length && !change.custom)) {
    return others.length === devices.length ? devices : others;
  }
  return [...others, { ...change, sessionId: session.id }];
}

export function sameRegistration(
  device: PushDevice,
  snapshot: PushDevice | undefined,
): boolean {
  return (
    snapshot?.token === device.token &&
    snapshot.sessionId === device.sessionId &&
    snapshot.updatedAt === device.updatedAt &&
    snapshot.registrationId === device.registrationId &&
    snapshot.language === device.language &&
    snapshot.custom === device.custom &&
    snapshot.events.length === device.events.length &&
    snapshot.events.every((event) => device.events.includes(event))
  );
}

export function withoutRejectedDevices(
  devices: PushDevice[],
  rejected: PushDevice[],
): PushDevice[] {
  const snapshots = new Map(rejected.map((entry) => [entry.token, entry]));
  const kept = devices.filter(
    (entry) => !sameRegistration(entry, snapshots.get(entry.token)),
  );
  return kept.length === devices.length ? devices : kept;
}

export function alertUrl(event: CarEventId): string {
  return event.startsWith("charging-") ? "/charging" : "/";
}

export function alertMessages(
  devices: PushDevice[],
  carId: number,
  alerts: CarAlert[],
): PushMessage[] {
  return alerts.flatMap((alert) =>
    devices
      .filter((device) => device.events.includes(alert.event))
      .map((device) => {
        const t = appTranslator(device.language ?? "en");
        const message = alert.message;
        const values = message?.values.map((value, index) =>
          message.translate.includes(index) && typeof value === "string"
            ? t(value)
            : value,
        );
        return {
          to: device.token,
          title: t(eventTitle(alert.event)),
          body: message && values ? t(message.key, ...values) : alert.body,
          data: { event: alert.event, carId, url: alertUrl(alert.event) },
          sound: "default" as const,
          priority: "high" as const,
          channelId: alert.event,
        };
      }),
  );
}

export function testMessage(
  token: string,
  language: AppLanguage = "en",
): PushMessage {
  const t = appTranslator(language);
  return {
    to: token,
    title: "My Tesla",
    body: t("Alerts reach this phone."),
    data: { event: "test", carId: null, url: "/" },
    sound: "default",
    priority: "high",
  };
}

export function deadTokens(
  messages: PushMessage[],
  tickets: PushTicket[],
): string[] {
  return messages.flatMap((message, index) => {
    const ticket = tickets[index];
    return ticket?.status === "error" &&
      ticket.details?.error === "DeviceNotRegistered"
      ? [message.to]
      : [];
  });
}
