import { DatabaseConfigError } from "./database-config";

type HealthBody =
  | { status: "ok"; database: "ok" }
  | { status: "degraded"; database: "unreachable"; detail: string };

export type HealthResult = {
  httpStatus: 200 | 503;
  body: HealthBody;
};

const defaultPingTimeoutMs = 3_000;
const recoveryIntervalMs = 30_000;

class PingTimeout extends Error {}

function diagnostic(error: unknown): string {
  if (error instanceof DatabaseConfigError || error instanceof PingTimeout) {
    return error.message;
  }
  if (error instanceof Error && error.name === "DemoUnavailableError") {
    return error.message;
  }
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (
    typeof code === "string" &&
    /^(?:[0-9A-Z]{5}|ECONNREFUSED|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|CONNECT_TIMEOUT)$/.test(
      code,
    )
  ) {
    return "Database error " + code;
  }
  return "Database connection failed.";
}

export function createHealthProbe(
  ping: () => Promise<unknown>,
  timeoutMs = defaultPingTimeoutMs,
): () => Promise<HealthResult> {
  let pending: { result: Promise<HealthResult>; startedAt: number } | undefined;
  let running = 0;
  return () => {
    const now = Date.now();
    if (
      pending &&
      (running >= 2 ||
        now - pending.startedAt < Math.max(timeoutMs, recoveryIntervalMs))
    ) {
      return pending.result;
    }
    running += 1;
    const work: Promise<unknown> = Promise.resolve()
      .then(ping)
      .finally(() => {
        running -= 1;
        if (pending?.result === result) pending = undefined;
      });
    const result = checkHealth(() => work, timeoutMs);
    pending = { result, startedAt: now };
    return result;
  };
}

export async function checkHealth(
  ping: () => Promise<unknown>,
  timeoutMs = defaultPingTimeoutMs,
): Promise<HealthResult> {
  try {
    await withTimeout(ping(), timeoutMs);
    return { httpStatus: 200, body: { status: "ok", database: "ok" } };
  } catch (error) {
    console.error("Health check:", diagnostic(error));
    return {
      httpStatus: 503,
      body: {
        status: "degraded",
        database: "unreachable",
        detail: "The database did not answer. The server log has the reason.",
      },
    };
  }
}

async function withTimeout<T>(work: Promise<T>, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new PingTimeout(`The database did not answer in ${timeoutMs} ms.`),
        ),
      timeoutMs,
    );
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
