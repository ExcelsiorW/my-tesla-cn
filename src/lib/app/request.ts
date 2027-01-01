import "server-only";
import { connection } from "next/server";
import { findCar } from "../queries";
import { getAppLanguage, getPreferences, getTimeZone } from "../viewer";
import { appFormatter } from "./locale";
import { apiUnauthorized } from "../auth/session";

export { readJsonBody } from "./json-body";

const recordId = /^\d{1,9}$/;

export function appJson(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export function appNotFound(): Response {
  return appJson({ error: "No such record." }, 404);
}

export function parseId(value: string): number | null {
  return recordId.test(value) ? Number(value) : null;
}

export { getAppLanguage };

export async function appContext(params: Promise<{ carId: string }>) {
  await connection();
  if (await apiUnauthorized()) return null;
  const { carId } = await params;
  const id = parseId(carId);
  const [car, preferences, timeZone, language] = await Promise.all([
    id === null ? null : findCar(id),
    getPreferences(),
    getTimeZone(),
    getAppLanguage(),
  ]);
  const f = appFormatter(preferences, timeZone, language);
  return car
    ? {
        car,
        f,
        preferences,
        showMaps: preferences.maps === "show",
        now: new Date(),
      }
    : null;
}
