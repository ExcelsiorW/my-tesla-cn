import { connection } from "next/server";
import type { PushCatalog } from "@/lib/app/contract";
import { getAppLanguage, readJsonBody } from "@/lib/app/request";
import { appTranslator } from "@/lib/app/locale";
import { apiUnauthorized, currentSession } from "@/lib/auth/session";
import { deliver, pushEnabled } from "@/lib/push/alerts";
import { readDevices, saveDevice } from "@/lib/push/device-store";
import { isPushToken, parseDevice, testMessage } from "@/lib/push/devices";
import { carEvents } from "@/lib/push/events";

const noStore = { "Cache-Control": "private, no-store" };

function problem(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: noStore });
}

async function bodyToken(request: Request): Promise<string | null> {
  const body = await readJsonBody(request);
  const token = (body as { token?: unknown } | undefined)?.token;
  return isPushToken(token) ? token : null;
}

export async function GET() {
  await connection();
  const denied = await apiUnauthorized();
  if (denied) return denied;
  const t = appTranslator(await getAppLanguage());
  return Response.json(
    {
      enabled: pushEnabled(),
      events: carEvents.map((event) => ({
        ...event,
        title: t(event.title),
        description: t(event.description),
      })),
    } satisfies PushCatalog,
    { headers: noStore },
  );
}

export async function PUT(request: Request) {
  const signedIn = await currentSession();
  const denied = await apiUnauthorized(signedIn);
  if (denied) return denied;
  if (!signedIn || !pushEnabled())
    return problem(409, "Push alerts need the MQTT feed.");
  const device = parseDevice(
    await readJsonBody(request),
    new Date(),
    signedIn.session.id,
  );
  if (!device) {
    return problem(400, "Send a JSON body with an Expo push token and events.");
  }
  const result = await saveDevice(signedIn.session, device);
  if (result === "inactive") return problem(401, "Sign in to My Tesla.");
  if (result === "conflict") {
    return problem(409, "Another signed-in phone uses this push token.");
  }
  return Response.json(device, { headers: noStore });
}

export async function DELETE(request: Request) {
  const signedIn = await currentSession();
  const denied = await apiUnauthorized(signedIn);
  if (denied) return denied;
  const token = await bodyToken(request);
  if (!token) return problem(400, "Send a JSON body with an Expo push token.");
  if (signedIn) await saveDevice(signedIn.session, token);
  return new Response(null, { status: 204, headers: noStore });
}

export async function POST(request: Request) {
  const signedIn = await currentSession();
  const denied = await apiUnauthorized(signedIn);
  if (denied) return denied;
  if (!signedIn || !pushEnabled())
    return problem(409, "Push alerts need the MQTT feed.");
  const token = await bodyToken(request);
  if (!token) return problem(400, "Send a JSON body with an Expo push token.");
  const saved = (await readDevices()).find((entry) => entry.token === token);
  if (!saved || saved.sessionId !== signedIn.session.id) {
    return problem(404, "Turn on an alert on this phone first.");
  }
  try {
    if (!(await deliver([testMessage(token, saved.language)], [saved]))) {
      return problem(401, "Sign in to My Tesla.");
    }
  } catch {
    return problem(502, "The Expo push service did not take the alert.");
  }
  return new Response(null, { status: 204, headers: noStore });
}
