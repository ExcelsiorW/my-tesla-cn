import { describe, expect, test } from "bun:test";
import {
  DatabaseConfigError,
  defaultPoolMax,
  defaultStatementTimeoutMs,
  readDatabaseConfig,
} from "./database-config";

const readOnlyUrl = "postgresql://teslamate_ro:secret@database:5432/teslamate";

describe("readDatabaseConfig", () => {
  test("accepts the read-only role with the default limits", () => {
    expect(readDatabaseConfig({ DATABASE_URL: readOnlyUrl })).toEqual({
      url: readOnlyUrl,
      user: "teslamate_ro",
      statementTimeoutMs: defaultStatementTimeoutMs,
      poolMax: defaultPoolMax,
    });
  });

  test("reads the timeout and the pool size from the environment", () => {
    const config = readDatabaseConfig({
      DATABASE_URL: readOnlyUrl,
      STATEMENT_TIMEOUT_MS: "2500",
      DATABASE_POOL_MAX: "2",
    });
    expect(config.statementTimeoutMs).toBe(2500);
    expect(config.poolMax).toBe(2);
  });

  test("decodes a percent-encoded user name", () => {
    const config = readDatabaseConfig({
      DATABASE_URL: "postgres://dash%2Dreader:secret@database/teslamate",
    });
    expect(config.user).toBe("dash-reader");
  });

  test("keeps TLS and connection parameters for the driver", () => {
    const url = readOnlyUrl + "?sslmode=verify-full&connect_timeout=10";
    expect(readDatabaseConfig({ DATABASE_URL: url }).url).toBe(url);
  });

  test.each([
    "user=postgres",
    "%75ser=teslamate",
    "session_authorization=postgres",
    "role=another_role",
    "options=-c%20statement_timeout%3D0",
    "default_transaction_read_only=off",
    "TRANSACTION_READ_ONLY=off",
    "sslmode=verify-full&statement_timeout=0",
    "jit=on",
    "debug=true",
  ])("refuses a protected connection parameter %s", (query) => {
    expect(() =>
      readDatabaseConfig({ DATABASE_URL: readOnlyUrl + "?" + query }),
    ).toThrow("protected session options");
  });

  test.each([
    "postgres://broken%:secret@database/teslamate",
    "postgres://reader:secret%FF@database/teslamate",
    "postgres://reader%00extra:secret@database/teslamate",
    readOnlyUrl + "?application_name=dashboard%00extra",
  ])("reports malformed credentials without logging the URL %#", (url) => {
    expect(() => readDatabaseConfig({ DATABASE_URL: url })).toThrow(
      "Set DATABASE_URL to a valid URL.",
    );
  });

  test.each([
    [{}, "Set DATABASE_URL"],
    [{ DATABASE_URL: "   " }, "Set DATABASE_URL"],
    [{ DATABASE_URL: "not a url" }, "valid URL"],
    [{ DATABASE_URL: "mysql://reader:secret@database/teslamate" }, "scheme"],
    [{ DATABASE_URL: "postgresql://database/teslamate" }, "database user"],
  ])("refuses an unusable DATABASE_URL %#", (environment, message) => {
    expect(() => readDatabaseConfig(environment)).toThrow(DatabaseConfigError);
    expect(() => readDatabaseConfig(environment)).toThrow(message);
  });

  test.each(["teslamate", "postgres", "Postgres"])(
    "refuses the privileged user %s",
    (user) => {
      expect(() =>
        readDatabaseConfig({
          DATABASE_URL: `postgresql://${user}:secret@database/teslamate`,
        }),
      ).toThrow(`not the privileged user "${user}"`);
    },
  );

  test.each(["0", "-5", "1.5", "soon", "9007199254740992"])(
    "refuses the statement timeout %s",
    (value) => {
      expect(() =>
        readDatabaseConfig({
          DATABASE_URL: readOnlyUrl,
          STATEMENT_TIMEOUT_MS: value,
        }),
      ).toThrow("STATEMENT_TIMEOUT_MS");
    },
  );
});
