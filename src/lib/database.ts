import "server-only";
import type postgres from "postgres";
import { openTeslaMate } from "./database-client";
import {
  demoDatabaseAvailable,
  demoUnavailableMessage,
  isDemoMode,
} from "./demo/mode";
import { createSql, type Row } from "./sql-template";
import { processWide } from "./sqlite";

export class DemoUnavailableError extends Error {
  name = "DemoUnavailableError";
}

function demoClient(): postgres.Sql {
  const sql = createSql(async (text, params) => {
    let demoDatabase: typeof import("./demo/database").demoDatabase;
    try {
      ({ demoDatabase } = await import("./demo/database"));
    } catch {
      throw new DemoUnavailableError(demoUnavailableMessage);
    }
    const db = await demoDatabase();
    return (await db.query<Row>(text, params)).rows;
  });
  return sql as unknown as postgres.Sql;
}

export function database(): postgres.Sql {
  return processWide("database", () => {
    if (isDemoMode(process.env)) {
      if (!demoDatabaseAvailable(process.env)) {
        throw new DemoUnavailableError(demoUnavailableMessage);
      }
      return demoClient();
    }
    return openTeslaMate();
  });
}
