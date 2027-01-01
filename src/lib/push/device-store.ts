import "server-only";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { authStore } from "../auth/session";
import type { Session } from "../auth/store";
import { updateJsonFile } from "../json-file";
import { preferencesPath } from "../preferences-store";
import {
  parseDevices,
  withDevice,
  withoutRejectedDevices,
  type PushDevice,
} from "./devices";

function devicesPath(): string {
  return join(dirname(preferencesPath()), "push-devices.json");
}

export function activeSessions(): (id: string) => boolean {
  const now = Date.now();
  const sessions = new Map<string, boolean>();
  return (id: string) => {
    if (!sessions.has(id)) {
      sessions.set(id, authStore().sessionActive(id, now));
    }
    return sessions.get(id) === true;
  };
}

function updateDevices(
  update: (
    devices: PushDevice[],
    active: (id: string) => boolean,
  ) => PushDevice[],
): Promise<void> {
  return updateJsonFile(devicesPath(), (current) => {
    const saved = parseDevices(current);
    const active = activeSessions();
    const devices = saved.filter(
      (entry) => entry.sessionId !== null && active(entry.sessionId),
    );
    const next = update(devices, active);
    if (next === devices && saved.length === devices.length) return;
    return { version: 1, devices: next };
  });
}

export async function readDevices(): Promise<PushDevice[]> {
  let result: PushDevice[] = [];
  await updateDevices((devices) => {
    result = devices;
    return devices;
  });
  return result;
}

export async function readRegistrations(): Promise<PushDevice[]> {
  let result: PushDevice[] = [];
  await updateJsonFile(devicesPath(), (current) => {
    result = parseDevices(current);
  });
  return result;
}

type SaveResult = "saved" | "inactive" | "conflict";

export async function saveDevice(
  session: Session,
  change: PushDevice | string,
): Promise<SaveResult> {
  let result: SaveResult = "inactive";
  await updateDevices((devices, active) => {
    if (!active(session.id)) return devices;
    const registration =
      typeof change === "string"
        ? change
        : { ...change, registrationId: randomUUID() };
    const next = withDevice(devices, session, registration);
    result = next ? "saved" : "conflict";
    return next ?? devices;
  });
  return result;
}

export function removeDevices(rejected: PushDevice[]): Promise<void> {
  return updateDevices((devices) => withoutRejectedDevices(devices, rejected));
}
