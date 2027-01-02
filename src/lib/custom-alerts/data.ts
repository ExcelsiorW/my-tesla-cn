import "server-only";
import { database } from "../database";
import { parkingAnalysisQuery } from "../parking-analysis-sql";
import { commuteEnergy } from "../commute-data";
import type { ParkingObservation } from "../parking-analysis";
import { parkingEvidenceQuery } from "./parking-evidence-sql";
import {
  commuteMatches,
  parkingMatches,
  previewEvents,
  type AlertRule,
} from "./model";

type CommuteRows = Awaited<ReturnType<typeof commuteEnergy>>;

export type HistoricalEventCache = {
  parking(
    carId: number,
    lookbackDays: number,
    now: Date,
  ): Promise<ParkingObservation[]>;
  commute(
    userId: string,
    carId: number,
    timeZone: string,
    now: Date,
  ): Promise<CommuteRows>;
};

export function createHistoricalEventCache(): HistoricalEventCache {
  const parkingRows = new Map<string, Promise<ParkingObservation[]>>();
  const commuteRows = new Map<string, Promise<CommuteRows>>();
  return {
    parking(carId, lookbackDays, now) {
      const key = `${carId}:${lookbackDays}:${now.getTime()}`;
      let rows = parkingRows.get(key);
      if (!rows) {
        rows = parkingAnalysisQuery(database(), { carId, now, lookbackDays });
        parkingRows.set(key, rows);
      }
      return rows;
    },
    commute(userId, carId, timeZone, now) {
      const key = `${userId}:${carId}:${timeZone}:${now.getTime()}`;
      let rows = commuteRows.get(key);
      if (!rows) {
        rows = commuteEnergy(userId, carId, timeZone, now);
        commuteRows.set(key, rows);
      }
      return rows;
    },
  };
}

export async function historicalEvents(
  rule: AlertRule,
  userId: string,
  now: Date,
  timeZone: string,
  replay = false,
  cache?: HistoricalEventCache,
) {
  if (rule.kind === "parking") {
    const lookbackDays = replay ? 120 : 90;
    const rows = cache
      ? await cache.parking(rule.carId, lookbackDays, now)
      : await parkingAnalysisQuery(database(), {
          carId: rule.carId,
          now,
          lookbackDays,
        });
    const result = parkingMatches(rule, rows, now, timeZone);
    const latest = rows.reduce(
      (best, row) => Math.max(best, new Date(row.end).getTime()),
      -Infinity,
    );
    const latestMatches = result.events.filter(
      (event) => new Date(event.occurredAt).getTime() === latest,
    );
    let active: typeof latestMatches = [];
    let completed: typeof latestMatches = [];
    if (!replay && latestMatches.length) {
      const [evidence] = await parkingEvidenceQuery(
        database(),
        rule.carId,
        new Date(latest),
      );
      if (evidence?.active) active = latestMatches;
      else if (evidence?.completed && now.getTime() - latest <= 5 * 60_000)
        completed = latestMatches;
    }
    return { ...result, active, completed, sampleCount: rows.length };
  }
  if (rule.kind === "commute") {
    const rows = cache
      ? await cache.commute(userId, rule.carId, timeZone, now)
      : await commuteEnergy(userId, rule.carId, timeZone, now);
    const counts = ["outbound", "return"].map(
      (direction) => rows.filter((row) => row.direction === direction).length,
    );
    const events = commuteMatches(rows, now, timeZone);
    const latestIds = new Set(
      ["outbound", "return"].flatMap((direction) => {
        const group = rows
          .filter((row) => row.direction === direction)
          .sort(
            (a, b) => new Date(b.end).getTime() - new Date(a.end).getTime(),
          );
        return group[0] ? [group[0].id] : [];
      }),
    );
    return {
      events,
      active: events.filter(
        (event) => event.driveId !== null && latestIds.has(event.driveId),
      ),
      completed: [],
      insufficient: counts.every((count) => count < 13),
      sampleCount: rows.length,
    };
  }
  return {
    events: [],
    active: [],
    completed: [],
    insufficient: false,
    sampleCount: 0,
  };
}

export async function previewRule(
  rule: AlertRule,
  userId: string,
  now: Date,
  timeZone: string,
) {
  const result = await historicalEvents(rule, userId, now, timeZone, true);
  return {
    ...previewEvents(rule, result.events, now, timeZone),
    insufficient: result.insufficient,
    sampleCount: result.sampleCount,
  };
}
