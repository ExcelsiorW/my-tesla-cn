import "server-only";
import type postgres from "postgres";
import { openTeslaMate } from "./database-client";
import { isDemoMode } from "./demo/mode";
import { createSql, type Row } from "./sql-template";
import { processWide } from "./sqlite";

function demoClient(): postgres.Sql {
  const sql = createSql(async (text, params) => {
    const { demoDatabase } = await import("./demo/database");
    const db = await demoDatabase();
    return (await db.query<Row>(text, params)).rows;
  });
  return sql as unknown as postgres.Sql;
}

export function database(): postgres.Sql {
  return processWide("database", () => {
    if (isDemoMode(process.env)) return demoClient();
    return openTeslaMate();
  });
}
