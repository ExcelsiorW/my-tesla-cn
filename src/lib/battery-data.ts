import "server-only";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import type postgres from "postgres";
import { cache } from "react";
import { capacityHistoryQuery } from "./battery-capacity-sql";
import {
  batteryChargesSummaryQuery,
  type BatteryChargeTotals,
} from "./battery-charges-sql";
import { batteryChargingContextQuery } from "./battery-context-sql";
import { batteryHistoryBundleQuery } from "./battery-history-sql";
import { idlePeriodsQuery } from "./battery-idle-sql";
import { cacheBucketKey, cacheWindowSince } from "./cache-bucket";
import { database } from "./database";
import type { IdlePeriod } from "./insights";
import { latestRangedPositionDate } from "./latest-position-sql";
import { rangeColumn, type RangeKind } from "./range-columns";
import type { LevelTrendPoint, RangeGroup, StateTime } from "./trends";
import {
  chargeLevelTrendQuery,
  projectedRangesQuery,
  stateTimesQuery,
} from "./trends-sql";
import { getEfficiencyRangeKind, getRangeKind } from "./viewer";

export type BatteryTotals = BatteryChargeTotals;

export type BatteryNow = {
  rangeAt100Km: number | null;
  at: Date | null;
};

export const capacityHistory = cache(async (carId: number) => {
  await connection();
  return capacityHistoryQuery(database(), carId, await getRangeKind());
});

export const batteryChargingContext = cache(
  async (carId: number, from: Date, to: Date) => {
    await connection();
    return batteryChargingContextQuery(database(), carId, from, to);
  },
);

export const batteryHistoryBundle = cache(async (carId: number) => {
  await connection();
  return batteryHistoryBundleQuery(database(), carId, await getRangeKind());
});

export const batteryNow = cache(async (carId: number): Promise<BatteryNow> => {
  await connection();
  const kind = await getRangeKind();
  const range = rangeColumn(kind, "positions", "battery");
  const latest = database()`usable_battery_level > 0 and ${range} is not null`;
  const [row] = await database()<BatteryNow[]>`
    select
      (${range} * 100.0 / usable_battery_level)::float8 as "rangeAt100Km",
      date at time zone 'UTC' as at
    from positions
    where car_id = ${carId}
      and ${latest}
      and date >= ${latestRangedPositionDate(database(), carId, latest)}
    order by date desc
    limit 1
  `;
  return row ?? { rangeAt100Km: null, at: null };
});

export const batteryChargesSummary = cache(
  async (carId: number, from: Date | null) => {
    await connection();
    return batteryChargesSummaryQuery(database(), carId, from);
  },
);

function levelTimeQuery(sql: postgres.Sql, carId: number, since: Date) {
  return sql<{ level: number; seconds: number }[]>`
    select level, sum(seconds)::float8 as seconds
    from (
      select
        battery_level::int as level,
        least(
          extract(epoch from lead(date) over (order by date) - date),
          86400
        ) as seconds
      from positions
      where car_id = ${carId}
        and battery_level is not null
        and date >= (${since.toISOString()}::timestamptz at time zone 'UTC')
    ) t
    where seconds is not null
    group by level
    order by level
  `;
}

async function cachedLevelTime(carId: number, fromKey: string) {
  "use cache";
  cacheLife("minutes");
  return levelTimeQuery(database(), carId, cacheWindowSince(fromKey));
}

export const levelTime = cache(
  async (
    carId: number,
    from: Date | null,
  ): Promise<{ level: number; seconds: number }[]> => {
    await connection();
    return cachedLevelTime(carId, cacheBucketKey(from));
  },
);

export const idlePeriods = cache(
  async (
    carId: number,
    from: Date | null,
    minimumHours = 6,
  ): Promise<IdlePeriod[]> => {
    await connection();
    const [kind, energyKind] = await Promise.all([
      getRangeKind(),
      getEfficiencyRangeKind(),
    ]);
    return idlePeriodsQuery(database(), {
      carId,
      from,
      kind,
      energyKind,
      minimumHours,
    });
  },
);

async function cachedChargeLevelTrend(carId: number, fromKey: string) {
  "use cache";
  cacheLife("minutes");
  return chargeLevelTrendQuery(database(), carId, cacheWindowSince(fromKey));
}

export const chargeLevelTrend = cache(
  async (carId: number, from: Date | null): Promise<LevelTrendPoint[]> => {
    await connection();
    return cachedChargeLevelTrend(carId, cacheBucketKey(from));
  },
);

async function cachedProjectedRanges(
  carId: number,
  fromKey: string,
  kind: RangeKind,
) {
  "use cache";
  cacheLife("minutes");
  return projectedRangesQuery(
    database(),
    carId,
    cacheWindowSince(fromKey),
    kind,
  );
}

export const projectedRanges = cache(
  async (
    carId: number,
    from: Date | null,
  ): Promise<{ byTemperature: RangeGroup[]; byLevel: RangeGroup[] }> => {
    await connection();
    const kind = await getRangeKind();
    return cachedProjectedRanges(carId, cacheBucketKey(from), kind);
  },
);

export const stateTimes = cache(
  async (
    carId: number,
    from: Date | null,
    until: Date,
  ): Promise<StateTime[]> => {
    await connection();
    return stateTimesQuery(database(), carId, from ?? new Date(0), until);
  },
);
