import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, test } from "bun:test";
import type postgres from "postgres";
import { demoSchema } from "../demo/schema";
import { createSql } from "../sql-template";
import { parkingEvidenceQuery } from "./parking-evidence-sql";

let db: PGlite;
let sql: postgres.Sql;
const at = new Date("2026-12-31T12:00:00.000Z");

beforeAll(async () => {
  db = new PGlite();
  await db.exec(demoSchema);
  await db.exec(`
    set timezone = 'UTC';
    insert into positions (id, car_id, date, latitude, longitude, battery_level, odometer)
      values (1, 1, '2026-12-31 12:00:00.000123', 0, 0, 70, 100);
  `);
  sql = createSql(
    async (text, params) => (await db.query(text, params)).rows as never,
  ) as unknown as postgres.Sql;
});

afterAll(async () => {
  await db.close();
});

test("recognizes microsecond readings and rejects a stop after a later activity", async () => {
  expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
    active: true,
    completed: false,
  });
  await db.exec(`begin;
    insert into drives (id, car_id, start_date, end_date, start_position_id, start_km)
      values (1, 1, '2026-12-31 12:30:00', null, 1, 100);
  `);
  try {
    expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
      active: false,
      completed: false,
    });
  } finally {
    await db.exec("rollback");
  }
});

test("does not mistake a reading inside an open drive for a parked observation", async () => {
  await db.exec(`begin;
    insert into drives (id, car_id, start_date, end_date, start_position_id, start_km)
      values (1, 1, '2026-12-31 11:55:00', null, 1, 100);
  `);
  try {
    expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
      active: false,
      completed: false,
    });
  } finally {
    await db.exec("rollback");
  }
});

test("identifies an ending drive or charge and rejects it after a subsequent activity", async () => {
  await db.exec(`begin;
    insert into drives (id, car_id, start_date, end_date, start_position_id, start_km)
      values (1, 1, '2026-12-31 12:00:00.000123', null, 1, 100);
  `);
  try {
    expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
      active: false,
      completed: true,
    });
    await db.exec(`insert into charging_processes (id, car_id, position_id, start_date, end_date, start_battery_level)
      values (1, 1, 1, '2026-12-31 12:30:00', null, 70)`);
    expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
      active: false,
      completed: false,
    });
  } finally {
    await db.exec("rollback");
  }
  await db.exec(`begin;
    insert into charging_processes (id, car_id, position_id, start_date, end_date, start_battery_level)
      values (1, 1, 1, '2026-12-31 12:00:00.000123', null, 70);
  `);
  try {
    expect((await parkingEvidenceQuery(sql, 1, at))[0]).toEqual({
      active: false,
      completed: true,
    });
  } finally {
    await db.exec("rollback");
  }
});
