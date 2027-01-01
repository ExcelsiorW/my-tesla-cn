import "server-only";
import postgres from "postgres";
import { readDatabaseConfig } from "./database-config";

export function openTeslaMate(): postgres.Sql {
  const config = readDatabaseConfig(process.env);
  return postgres(config.url, {
    user: config.user,
    max: config.poolMax,
    connection: {
      application_name: "my-tesla",
      default_transaction_read_only: true,
      statement_timeout: config.statementTimeoutMs,
      jit: "off",
    },
  });
}
