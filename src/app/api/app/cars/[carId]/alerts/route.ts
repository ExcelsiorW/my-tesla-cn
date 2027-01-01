import { randomUUID } from "node:crypto";
import {
  appContext,
  appJson,
  appNotFound,
  readJsonBody,
} from "@/lib/app/request";
import { authStore, currentSession } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo/mode";
import { pushEnabled } from "@/lib/push/alerts";
import { readDevices } from "@/lib/push/device-store";
import { previewRule } from "@/lib/custom-alerts/data";
import { parseRule, ruleEnabledAt } from "@/lib/custom-alerts/model";
import { changeAlertStore, readAlertStore } from "@/lib/custom-alerts/store";
import type { CustomAlertsPage } from "@/lib/app/contract";

type Context = { params: Promise<{ carId: string }> };

async function context(params: Context["params"]) {
  const car = await appContext(params);
  const signedIn = await currentSession();
  return car ? { ...car, signedIn } : null;
}

async function page(car: NonNullable<Awaited<ReturnType<typeof context>>>) {
  const signedIn = car.signedIn;
  const store = signedIn ? await readAlertStore() : { rules: [], history: [] };
  const registrations = signedIn ? await readDevices() : [];
  const devices = signedIn
    ? authStore()
        .listSessions(signedIn.user.id, Date.now())
        .filter(
          (session) =>
            session.kind === "device" &&
            session.status === "active" &&
            ["ios", "android", "phone"].includes(session.platform ?? ""),
        )
        .map((session) => ({
          id: session.id,
          name: session.name ?? "Phone",
          registered: registrations.some(
            (device) => device.sessionId === session.id && device.custom,
          ),
        }))
    : [];
  const { id } = car.car;
  return {
    rules: store.rules
      .filter((rule) => rule.userId === signedIn?.user.id && rule.carId === id)
      .map((rule) => ({
        id: rule.id,
        carId: rule.carId,
        kind: rule.kind,
        enabled: rule.enabled,
        enabledAt: rule.enabledAt,
        deviceIds: rule.deviceIds,
        quietStart: rule.quietStart,
        quietEnd: rule.quietEnd,
        cooldownMinutes: rule.cooldownMinutes,
        parkingMode: rule.parkingMode,
        parkingHours: rule.parkingHours,
        parkingLoss: rule.parkingLoss,
      })),
    devices,
    history: store.history
      .filter((item) => item.userId === signedIn?.user.id && item.carId === id)
      .slice(-100)
      .reverse()
      .map((item) => ({
        key: item.key,
        kind: item.kind,
        occurredAt: item.occurredAt,
        detectedAt: item.detectedAt,
        detail: item.detail,
        day: item.day,
        driveId: item.driveId,
        ruleId: item.ruleId,
        deviceId: item.deviceId,
        status: item.status,
      })),
    available: !isDemoMode() && pushEnabled(),
    reason: isDemoMode() ? "demo" : !pushEnabled() ? "mqtt" : null,
    timeZone: car.f.timeZone,
  } satisfies CustomAlertsPage;
}

export async function GET(_request: Request, { params }: Context) {
  const car = await context(params);
  if (!car) return appNotFound();
  return appJson(await page(car));
}

export async function POST(request: Request, { params }: Context) {
  const car = await context(params);
  if (!car) return appNotFound();
  const body = (await readJsonBody(request)) as
    { action?: unknown; rule?: unknown } | undefined;
  const input = body?.rule as { id?: unknown } | undefined;
  const id =
    typeof input?.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(input.id)
      ? input.id
      : randomUUID();
  const rule = parseRule(body?.rule, car.car.id, id);
  if (!rule) return appJson({ error: "Check the alert rule values." }, 400);
  if (body?.action === "preview") {
    if (rule.kind !== "parking" && rule.kind !== "commute")
      return appJson({ error: "This rule has no historical preview." }, 400);
    const allowed = car.signedIn
      ? (await page(car)).devices
          .filter((device) => device.registered)
          .map((device) => device.id)
      : [];
    return appJson(
      await previewRule(
        {
          ...rule,
          deviceIds: rule.deviceIds.filter((id) => allowed.includes(id)),
        },
        car.signedIn?.user.id ?? "demo",
        car.now,
        car.f.timeZone,
      ),
    );
  }
  if (body?.action !== "save" || !car.signedIn)
    return appJson({ error: "The demo cannot save alert rules." }, 409);
  const signedIn = car.signedIn;
  const devices = authStore()
    .listSessions(signedIn.user.id, Date.now())
    .filter(
      (session) =>
        session.kind === "device" &&
        session.status === "active" &&
        ["ios", "android", "phone"].includes(session.platform ?? ""),
    );
  if (
    rule.enabled &&
    !rule.deviceIds.every((id) => devices.some((device) => device.id === id))
  )
    return appJson({ error: "Choose a paired phone." }, 400);
  let result: "saved" | "missing" | "limit" = "saved";
  await changeAlertStore((store) => {
    const index = store.rules.findIndex(
      (entry) =>
        entry.userId === signedIn.user.id &&
        entry.carId === car.car.id &&
        entry.id === id,
    );
    if (input?.id && index < 0) {
      result = "missing";
      return;
    }
    if (
      index < 0 &&
      store.rules.filter((entry) => entry.userId === signedIn.user.id).length >=
        100
    ) {
      result = "limit";
      return;
    }
    const previous = store.rules[index];
    rule.enabled = previous ? rule.enabled : false;
    rule.enabledAt = ruleEnabledAt(previous, rule, new Date());
    const owned = { ...rule, userId: signedIn.user.id };
    if (index < 0) store.rules.push(owned);
    else store.rules[index] = owned;
  });
  if (result !== "saved")
    return appJson(
      {
        error: result === "missing" ? "No such rule." : "Too many alert rules.",
      },
      result === "missing" ? 404 : 400,
    );
  return appJson(await page(car));
}

export async function DELETE(request: Request, { params }: Context) {
  const car = await context(params);
  if (!car) return appNotFound();
  if (!car.signedIn)
    return appJson({ error: "The demo cannot save alert rules." }, 409);
  const body = (await readJsonBody(request)) as { id?: unknown } | undefined;
  if (typeof body?.id !== "string")
    return appJson({ error: "No such rule." }, 400);
  const userId = car.signedIn.user.id;
  await changeAlertStore((store) => {
    store.rules = store.rules.filter(
      (rule) =>
        !(
          rule.id === body.id &&
          rule.userId === userId &&
          rule.carId === car.car.id
        ),
    );
    store.history = store.history.map((item) =>
      item.ruleId === body.id &&
      item.userId === userId &&
      item.carId === car.car.id &&
      item.status === "pending"
        ? { ...item, status: "recovered" }
        : item,
    );
  });
  return appJson(await page(car));
}
