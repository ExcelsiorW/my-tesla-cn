import { cookies } from "next/headers";
import { connection } from "next/server";
import { apiUnauthorized, currentSession } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo/mode";
import {
  preferencesCookieName,
  readPreferencesCookie,
} from "@/lib/demo/preferences-cookie";
import { rawIslandActivity } from "@/lib/live/island";
import { getLive } from "@/lib/live/live";
import { parsePreferences } from "@/lib/preferences";
import { readUserPreferences } from "@/lib/preferences-store";

async function livePreference(viewer: string | null): Promise<boolean> {
  if (isDemoMode()) {
    const jar = await cookies();
    return parsePreferences(
      readPreferencesCookie(jar.get(preferencesCookieName)?.value),
    ).overview.live;
  }
  if (viewer) {
    for (const key of [viewer, "owner"]) {
      const stored = await readUserPreferences(key).catch(() => null);
      if (stored !== null) return parsePreferences(stored).overview.live;
    }
  }
  return parsePreferences(null).overview.live;
}

export async function GET(
  _request: Request,
  context: RouteContext<"/api/cars/[carId]/activity">,
) {
  await connection();
  const signedIn = await currentSession();
  const denied = await apiUnauthorized(signedIn);
  if (denied) return denied;
  const carId = Number((await context.params).carId);
  if (!Number.isSafeInteger(carId) || carId <= 0) {
    return new Response(null, { status: 404 });
  }
  const renderedAt = Date.now();
  const viewer = signedIn?.user.email.toLowerCase() ?? null;
  const enabled = await livePreference(viewer);
  const live = enabled ? await getLive(carId) : null;
  const activity =
    enabled && live?.connected ? rawIslandActivity(live.view) : null;
  return Response.json(
    { activity, renderedAt },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
