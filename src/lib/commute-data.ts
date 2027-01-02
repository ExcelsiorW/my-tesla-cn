import "server-only";
import { cookies } from "next/headers";
import { currentSession } from "./auth/session";
import { commutePage } from "./app/commute";
import { capacityHistory } from "./battery-data";
import {
  commuteDays,
  commuteStart,
  parseCommute,
  compactCommute,
  expandCommute,
} from "./commute";
import { commuteQuery, usableLevelQuery } from "./commute-sql";
import { database } from "./database";
import { dataFile } from "./data-file";
import { isDemoMode } from "./demo/mode";
import {
  preferencesCookieOptions,
  readPreferencesCookie,
} from "./demo/preferences-cookie";
import type { Formatter } from "./format";
import { batteryCapacity, periodStart, type PeriodId } from "./insights";
import { readJsonFile, updateJsonFile } from "./json-file";
import { frequentRoutes } from "./places-data";
import { getEfficiencyRangeKind } from "./viewer";
import type { RangeKind } from "./range-columns";

const storePath = () => dataFile(process.env, "commutes.json");
const preferredRangeTtlMs = 5 * 60_000;
let preferredRangeCache: { at: number; kind: RangeKind } | null = null;

async function preferredRangeKind(
  sql: ReturnType<typeof database>,
): Promise<RangeKind> {
  if (
    preferredRangeCache &&
    Date.now() - preferredRangeCache.at < preferredRangeTtlMs
  ) {
    return preferredRangeCache.kind;
  }
  const [row] = await sql<
    { kind: string }[]
  >`select preferred_range::text as kind from settings order by id limit 1`;
  const kind: RangeKind = row?.kind === "ideal" ? "ideal" : "rated";
  preferredRangeCache = { at: Date.now(), kind };
  return kind;
}
const cookieName = (carId: number) => `my-tesla-commute-${carId}`;

async function keyFor(carId: number) {
  const session = await currentSession();
  if (!session) throw new Error("Sign in to My Tesla.");
  return `${session.user.id}:${carId}`;
}

function entries(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

async function saved(carId: number) {
  if (isDemoMode())
    return expandCommute(
      readPreferencesCookie((await cookies()).get(cookieName(carId))?.value),
    );
  const key = await keyFor(carId);
  return parseCommute(entries(await readJsonFile(storePath()))[key]);
}

export async function saveCommute(
  carId: number,
  value: unknown,
  now: Date,
  timeZone: string,
) {
  const settings = parseCommute(value);
  if (value !== null && !settings) return false;
  if (settings) {
    const matches = await commuteQuery(database(), {
      carId,
      anchor: settings.driveId,
      since: commuteStart(now, timeZone, 365),
      now,
      timeZone,
      kind: await getEfficiencyRangeKind(),
    });
    if (!matches.some((d) => d.id === settings.driveId)) return false;
    const ids = new Set(matches.map((d) => d.id));
    if (settings.variants.some((d) => !ids.has(d.id))) return false;
  }
  if (isDemoMode()) {
    const jar = await cookies();
    if (settings)
      jar.set(
        cookieName(carId),
        JSON.stringify(compactCommute(settings)),
        preferencesCookieOptions,
      );
    else jar.delete(cookieName(carId));
  } else {
    const key = await keyFor(carId);
    await updateJsonFile(storePath(), (current) => {
      const all = entries(current);
      if (settings) all[key] = settings;
      else delete all[key];
      return all;
    });
  }
  return true;
}

export async function commuteEnergy(
  userId: string,
  carId: number,
  timeZone: string,
  now = new Date(),
) {
  const settings = isDemoMode()
    ? userId === "demo"
      ? await saved(carId)
      : null
    : parseCommute(
        entries(await readJsonFile(storePath()))[`${userId}:${carId}`],
      );
  if (!settings) return [];
  const sql = database();
  const kind = await preferredRangeKind(sql);
  const since = commuteStart(now, timeZone, 365);
  const drives = await commuteQuery(sql, {
    carId,
    anchor: settings.driveId,
    since,
    now,
    timeZone,
    kind,
  });
  return commuteDays(drives, settings.days, timeZone).flatMap(
    ({ id, start, end, direction, kwh }) =>
      start >= since && kwh !== null
        ? [{ id, start, end, direction, kwh }]
        : [],
  );
}

export async function loadCommute(
  carId: number,
  period: PeriodId,
  now: Date,
  f: Formatter,
  days: number,
) {
  const timeZone = f.timeZone;
  const [settings, frequent, kind] = await Promise.all([
    saved(carId),
    frequentRoutes(carId, periodStart(period, now), timeZone),
    getEfficiencyRangeKind(),
  ]);
  const routeName = (r: (typeof frequent)[number]) =>
    `${r.from} → ${r.to} · ${f.distance(r.typicalKm)}`;
  const routes = frequent.map((r) => ({
    id: r.fastestId,
    title: routeName(r) + " · " + f.t("{0} drives", r.drives),
  }));
  if (!settings)
    return commutePage(
      routes,
      null,
      [],
      { reading: null, capacity: null },
      now,
      f,
    );
  const [drives, history, [reading]] = await Promise.all([
    commuteQuery(database(), {
      carId,
      anchor: settings.driveId,
      since: commuteStart(now, timeZone, 365),
      now,
      timeZone,
      kind,
    }),
    capacityHistory(carId),
    usableLevelQuery(database(), carId, now),
  ]);
  const selected = frequent.findIndex(
    (r) =>
      r.fastestId === settings.driveId ||
      drives.some((d) => d.id === r.fastestId && d.direction === "outbound"),
  );
  if (selected >= 0)
    routes[selected] = {
      id: settings.driveId,
      title: routeName(frequent[selected]),
    };
  else
    routes.unshift({
      id: settings.driveId,
      title: f.t("Saved commute · drive #{0}", settings.driveId),
    });
  const capacity =
    batteryCapacity(
      history.capacity.filter((p) => p.at <= now),
      history.usableKwhNew,
    )?.nowKwh ?? null;
  const page = commutePage(
    routes,
    settings,
    drives,
    { reading: reading ?? null, capacity },
    now,
    f,
    days,
  );
  const ids = new Set(page.drives.map((d) => d.id));
  page.settings = {
    ...settings,
    variants: settings.variants.filter((v) => ids.has(v.id)),
  };
  return page;
}
