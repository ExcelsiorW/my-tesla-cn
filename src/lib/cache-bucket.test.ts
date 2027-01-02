import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type postgres from "postgres";
import {
  cacheBucketKey,
  cacheWindowSince,
  edgesKey,
  parseEdgesKey,
} from "./cache-bucket";
import { demoSchema } from "./demo/schema";
import { createSql } from "./sql-template";
import type { LevelTrendPoint } from "./trends";
import { chargeLevelTrendQuery, projectedRangesQuery } from "./trends-sql";

let db: PGlite;
let sql: postgres.Sql;

beforeAll(async () => {
  db = new PGlite();
  await db.exec("set timezone = 'UTC'");
  await db.exec(demoSchema);
  await db.exec(`
    insert into cars (id, eid, vid, vin, settings_id, efficiency, inserted_at, updated_at)
    values (1, 1, 1, 'SYNTHETIC1', 1, 0.15, now(), now()),
           (2, 2, 2, 'SYNTHETIC2', 2, 0.15, now(), now());
    insert into positions
      (id, car_id, date, latitude, longitude, battery_level,
       usable_battery_level, ideal_battery_range_km, rated_battery_range_km,
       outside_temp) values
      (1, 1, '2026-10-01 00:00:10', 10, 20, 80, 80, 400, 380, 20),
      (2, 1, '2026-10-01 00:00:30', 10, 20, 60, 60, 300, 280, 10);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

describe("cacheBucketKey", () => {
  test("keeps all time exact and floors rolling windows to whole minutes", () => {
    expect(cacheBucketKey(null)).toBe("epoch");
    expect(cacheWindowSince("epoch").getTime()).toBe(0);
    const boundary = Date.UTC(2026, 0, 1, 0, 0, 0);
    expect(cacheBucketKey(new Date(boundary))).toBe(`minute:${boundary}`);
    expect(cacheWindowSince(cacheBucketKey(new Date(boundary))).getTime()).toBe(
      boundary,
    );
    expect(cacheBucketKey(new Date(boundary + 10_000))).toBe(
      `minute:${boundary}`,
    );
    expect(cacheBucketKey(new Date(boundary + 59_999))).toBe(
      `minute:${boundary}`,
    );
    expect(cacheBucketKey(new Date(boundary + 60_000))).toBe(
      `minute:${boundary + 60_000}`,
    );
    expect(cacheBucketKey(new Date(0))).not.toBe(cacheBucketKey(null));
    expect(cacheWindowSince(cacheBucketKey(new Date(0))).getTime()).toBe(0);
  });
});

describe("edgesKey", () => {
  test("round-trips speed edges and separates different sets", () => {
    const edges = [0, 30, 60, 90, 120];
    expect(edgesKey(edges)).toBe("0,30,60,90,120");
    expect(parseEdgesKey(edgesKey(edges))).toEqual(edges);
    expect(parseEdgesKey("")).toEqual([]);
    expect(edgesKey([0, 30, 60])).not.toBe(edgesKey([0, 40, 60]));
  });
});

describe("minute snapshots for heavy position aggregations", () => {
  test("serves the prewarmed snapshot for the same bucket and refreshes on the next minute", async () => {
    const cache = new Map<string, Promise<LevelTrendPoint[]>>();
    const load = (carId: number, from: Date) => {
      const key = `${carId}:${cacheBucketKey(from)}`;
      let entry = cache.get(key);
      if (!entry) {
        entry = (async () => [
          ...(await chargeLevelTrendQuery(
            sql,
            carId,
            cacheWindowSince(cacheBucketKey(from)),
          )),
        ])();
        cache.set(key, entry);
      }
      return entry;
    };
    const first = await load(1, new Date("2026-10-01T00:00:10Z"));
    expect(first.map((row) => row.level)).toEqual([80, 60]);
    await db.exec(`
      insert into positions
        (id, car_id, date, latitude, longitude, battery_level,
         usable_battery_level, ideal_battery_range_km, rated_battery_range_km,
         outside_temp) values
        (3, 1, '2026-10-01 00:00:45', 10, 20, 20, 20, 100, 90, 5);
    `);
    const sameBucket = await load(1, new Date("2026-10-01T00:00:55Z"));
    expect(sameBucket).toBe(first);
    const freshQuery = await chargeLevelTrendQuery(
      sql,
      1,
      cacheWindowSince(cacheBucketKey(new Date("2026-10-01T00:00:55Z"))),
    );
    expect(freshQuery.map((row) => row.level)).toEqual([80, 60, 20]);
    await db.exec(`
      insert into positions
        (id, car_id, date, latitude, longitude, battery_level,
         usable_battery_level, ideal_battery_range_km, rated_battery_range_km,
         outside_temp) values
        (4, 1, '2026-10-01 00:01:10', 10, 20, 50, 50, 250, 230, 15);
    `);
    const prewarmed = await load(1, new Date("2026-10-01T00:01:05Z"));
    expect(prewarmed.map((row) => row.level)).toEqual([50]);
    await db.exec("update positions set battery_level = 55 where id = 4");
    const sameUpdatedBucket = await load(1, new Date("2026-10-01T00:01:40Z"));
    expect(sameUpdatedBucket).toBe(prewarmed);
    expect(sameUpdatedBucket.map((row) => row.level)).toEqual([50]);
    await db.exec(`
      insert into positions
        (id, car_id, date, latitude, longitude, battery_level,
         usable_battery_level, ideal_battery_range_km, rated_battery_range_km,
         outside_temp) values
        (5, 1, '2026-10-01 00:02:10', 10, 20, 70, 70, 350, 330, 25);
    `);
    const nextMinute = await load(1, new Date("2026-10-01T00:02:00Z"));
    expect(nextMinute.map((row) => row.level)).toEqual([70]);
    expect(nextMinute).not.toBe(prewarmed);
  });

  test("keeps empty results and separates range kinds", async () => {
    expect([
      ...(await chargeLevelTrendQuery(
        sql,
        2,
        cacheWindowSince(cacheBucketKey(new Date("2026-10-01T00:00:00Z"))),
      )),
    ]).toEqual([]);
    const since = cacheWindowSince(
      cacheBucketKey(new Date("2026-10-01T00:00:00Z")),
    );
    const rated = await projectedRangesQuery(sql, 1, since, "rated");
    const ideal = await projectedRangesQuery(sql, 1, since, "ideal");
    expect(rated.byTemperature.length).toBeGreaterThan(0);
    expect(rated.byTemperature[0].rangeKm).not.toBe(
      ideal.byTemperature[0].rangeKm,
    );
  });
});
