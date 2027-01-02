import { authorization, type Connection } from "@/connection/server";
import { responseProblem } from "./responses";
import { readLanguage } from "@/i18n/provider";
import { appTranslate, type AppLanguage } from "@/i18n/language";

const timeoutMs = 15_000;
const networkMessage =
  "The server did not answer. Check the address and the network.";

export class ApiError extends Error {
  name = "ApiError";
}

export class SignedOutError extends ApiError {
  name = "SignedOutError";
}

type RequestOptions = {
  method?: "GET" | "PUT" | "POST" | "DELETE";
  body?: unknown;
  timeoutMs?: number;
  language?: AppLanguage;
  signal?: AbortSignal;
};

function abortError(): Error {
  const error = new Error("The request was aborted.");
  error.name = "AbortError";
  return error;
}

async function serverMessage(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    const error = (body as { error?: unknown } | null)?.error;
    return typeof error === "string" ? error : null;
  } catch {
    return null;
  }
}

export async function request(
  connection: Connection,
  path: string,
  options: RequestOptions = {},
): Promise<unknown> {
  const language = options.language ?? readLanguage();
  const t = (key: string, ...values: (string | number)[]) =>
    appTranslate(language, key, ...values);
  const external = options.signal;
  if (external?.aborted) throw abortError();
  const controller = new AbortController();
  let timedOut = false;
  let cancelled = false;
  let rejectInterrupted: (error: Error) => void = () => {};
  const interrupted = new Promise<never>((_, reject) => {
    rejectInterrupted = reject;
  });
  const stop = (error: Error) => {
    controller.abort();
    rejectInterrupted(error);
  };
  const onAbort = () => {
    cancelled = true;
    stop(abortError());
  };
  external?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    stop(new ApiError(t(networkMessage)));
  }, options.timeoutMs ?? timeoutMs);
  const wait = <T>(work: Promise<T>) => Promise.race([work, interrupted]);
  const interruptError = (error: unknown): Error => {
    if (cancelled || external?.aborted) return abortError();
    if (timedOut) return new ApiError(t(networkMessage));
    if (error instanceof ApiError) return error;
    return new ApiError(t(networkMessage));
  };
  try {
    let response: Response;
    try {
      response = await wait(
        fetch(`${connection.url}${path}`, {
          method: options.method ?? "GET",
          headers: {
            Accept: "application/json",
            "X-My-Tesla-Language": language,
            ...(options.body === undefined
              ? {}
              : { "Content-Type": "application/json" }),
            ...authorization(connection),
          },
          body:
            options.body === undefined
              ? undefined
              : JSON.stringify(options.body),
          signal: controller.signal,
        }),
      );
    } catch (error) {
      throw interruptError(error);
    }
    if (cancelled || external?.aborted) throw abortError();
    if (response.status === 401 && connection.token) {
      throw new SignedOutError(
        t("This phone is signed out. Pair it again from Settings on the web."),
      );
    }
    const contentType = response.headers.get("content-type");
    if (response.status === 204) return null;
    if (!response.ok) {
      let message: string | null = null;
      try {
        message = await wait(serverMessage(response));
      } catch (error) {
        throw interruptError(error);
      }
      if (cancelled || external?.aborted) throw abortError();
      if (timedOut) throw new ApiError(t(networkMessage));
      const problem = responseProblem(
        response.status,
        contentType,
        message,
        language,
      );
      if (problem) throw new ApiError(t(problem));
      return null;
    }
    if (!contentType?.includes("application/json")) {
      const problem = responseProblem(
        response.status,
        contentType,
        null,
        language,
      );
      if (problem) throw new ApiError(t(problem));
    }
    let payload: unknown;
    try {
      payload = await wait(response.json());
    } catch (error) {
      throw interruptError(error);
    }
    if (cancelled || external?.aborted) throw abortError();
    if (timedOut) throw new ApiError(t(networkMessage));
    return payload;
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}
