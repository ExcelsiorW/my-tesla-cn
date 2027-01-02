import { calendarScope, type CalendarScope } from "../calendar-scope";
import { hashSecret, sameHash } from "./tokens";

export type CalendarAccess = { carId: number; scope: CalendarScope };

export function calendarAccess(
  carId: unknown,
  show: unknown,
): CalendarAccess | null {
  if (
    (typeof carId !== "string" && typeof carId !== "number") ||
    !/^[1-9]\d{0,4}$/.test(String(carId))
  )
    return null;
  const scope = calendarScope(show);
  if (show !== null && show !== undefined && show !== scope) return null;
  return { carId: Number(carId), scope };
}

export function calendarRequest(
  carId: string,
  search: URLSearchParams,
): CalendarAccess | null {
  if (search.getAll("token").length > 1 || search.getAll("show").length > 1) {
    return null;
  }
  return calendarAccess(carId, search.get("show"));
}

export function calendarHash(secret: string, access: CalendarAccess): Buffer {
  return hashSecret(
    JSON.stringify([
      "my-tesla/calendar/v2",
      access.carId,
      access.scope,
      secret,
    ]),
  );
}

export function matchesCalendarHash(
  stored: Uint8Array,
  secret: string,
  access: CalendarAccess,
): boolean {
  const scoped = sameHash(stored, calendarHash(secret, access));
  const legacy = sameHash(stored, hashSecret(secret));
  return scoped || legacy;
}
