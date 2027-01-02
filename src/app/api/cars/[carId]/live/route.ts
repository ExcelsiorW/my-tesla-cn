import { connection } from "next/server";
import { liveConnected, watchLive } from "@/lib/live/live";
import { changeStream } from "@/lib/live/stream";
import { apiUnauthorized, authStore, currentSession } from "@/lib/auth/session";

export async function GET(
  request: Request,
  context: RouteContext<"/api/cars/[carId]/live">,
) {
  await connection();
  const signedIn = await currentSession();
  const denied = await apiUnauthorized(signedIn);
  if (denied) return denied;
  const carId = Number((await context.params).carId);
  if (!Number.isSafeInteger(carId) || carId <= 0) {
    return new Response(null, { status: 404 });
  }
  const sessionId = signedIn?.session.id;
  if (!sessionId) return new Response(null, { status: 204 });
  const stream = changeStream(
    request.signal,
    (notify, status) => watchLive(carId, notify, status),
    () => authStore().sessionActive(sessionId, Date.now()),
    () => liveConnected(),
  );
  if (!stream) return new Response(null, { status: 204 });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
