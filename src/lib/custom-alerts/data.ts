import "server-only";
import { database } from "../database";
import { parkingAnalysisQuery } from "../parking-analysis-sql";
import { commuteEnergy } from "../commute-data";
import { parkingEvidenceQuery } from "./parking-evidence-sql";
import {
  commuteMatches,
  parkingMatches,
  previewEvents,
  type AlertRule,
} from "./model";

export async function historicalEvents(
  rule: AlertRule,
  userId: string,
  now: Date,
  timeZone: string,
  replay = false,
) {
  if (rule.kind === "parking") {
    const rows = await parkingAnalysisQuery(database(), {
      carId: rule.carId,
      now,
      lookbackDays: replay ? 120 : 90,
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
    const rows = await commuteEnergy(userId, rule.carId, timeZone, now);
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
