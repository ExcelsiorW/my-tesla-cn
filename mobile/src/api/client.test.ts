import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";

mock.module("@/i18n/provider", () => ({ readLanguage: () => "en" }));

const { ApiError, SignedOutError, request } = await import("./client");

const connection = { url: "https://tesla.example", token: "device-token" };
const originalFetch = globalThis.fetch;

function jsonResponse(
  body: unknown,
  status = 200,
  contentType = "application/json",
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": contentType },
  });
}

function hangingResponse(status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: () => new Promise<never>(() => {}),
  } as unknown as Response;
}

async function failure(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  return null;
}

beforeEach(() => {
  globalThis.fetch = originalFetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("mobile request cancellation and timeouts", () => {
  test("rejects a pre-aborted signal without calling fetch", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = mock(() => Promise.resolve(jsonResponse({})));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const error = await failure(
      request(connection, "/api/cars.json", { signal: controller.signal }),
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(ApiError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("maps an abort during fetch to AbortError", async () => {
    const controller = new AbortController();
    globalThis.fetch = ((_input: unknown, init?: { signal?: AbortSignal }) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
        );
      })) as unknown as typeof fetch;
    const promise = request(connection, "/api/cars.json", {
      signal: controller.signal,
    });
    controller.abort();
    const error = await failure(promise);
    expect((error as Error).name).toBe("AbortError");
    expect(error).not.toBeInstanceOf(ApiError);
  });

  test("aborts while the response body is still being read", async () => {
    const controller = new AbortController();
    let bodyStarted = false;
    globalThis.fetch = (() =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({ "content-type": "application/json" }),
        json: () => {
          bodyStarted = true;
          return new Promise<never>(() => {});
        },
      } as unknown as Response)) as unknown as typeof fetch;
    const promise = request(connection, "/api/cars.json", {
      signal: controller.signal,
      timeoutMs: 5_000,
    });
    for (let attempt = 0; attempt < 20 && !bodyStarted; attempt += 1) {
      await Promise.resolve();
    }
    expect(bodyStarted).toBe(true);
    controller.abort();
    const error = await failure(promise);
    expect((error as Error).name).toBe("AbortError");
  });

  test("times out while the response body is still being read", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(hangingResponse())) as unknown as typeof fetch;
    const error = await failure(
      request(connection, "/api/cars.json", { timeoutMs: 25 }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe("ApiError");
    expect((error as Error).message).toContain("did not answer");
  });

  test("times out while waiting for response headers", async () => {
    globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
    const error = await failure(
      request(connection, "/api/cars.json", { timeoutMs: 25 }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).message).toContain("did not answer");
  });

  test("times out while reading an error response body", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(hangingResponse(500))) as unknown as typeof fetch;
    const error = await failure(
      request(connection, "/api/cars.json", { timeoutMs: 25 }),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).message).toContain("did not answer");
  });

  test("keeps SignedOutError for a token device on 401", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        jsonResponse({ error: "Sign in." }, 401),
      )) as unknown as typeof fetch;
    const error = await failure(request(connection, "/api/cars.json"));
    expect(error).toBeInstanceOf(SignedOutError);
    expect((error as Error).name).toBe("SignedOutError");
    const signedOut = await failure(request(connection, "/api/cars.json"));
    expect(signedOut).toBeInstanceOf(SignedOutError);
  });

  test("uses ApiError for a 401 without a stored token", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        jsonResponse({ error: "Sign in." }, 401),
      )) as unknown as typeof fetch;
    const error = await failure(
      request({ url: connection.url, token: null }, "/api/cars.json"),
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(SignedOutError);
  });

  test("cancel before the deadline wins and timeout before cancel loses", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(hangingResponse())) as unknown as typeof fetch;
    const quick = new AbortController();
    const cancelled = request(connection, "/api/cars.json", {
      signal: quick.signal,
      timeoutMs: 100,
    });
    setTimeout(() => quick.abort(), 5);
    expect(((await failure(cancelled)) as Error).name).toBe("AbortError");

    const slow = new AbortController();
    const timedOut = request(connection, "/api/cars.json", {
      signal: slow.signal,
      timeoutMs: 15,
    });
    setTimeout(() => slow.abort(), 40);
    const error = await failure(timedOut);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe("ApiError");
  });

  test("keeps the proxy login ApiError for a 200 HTML page", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response("<html><body>Sign in to proxy</body></html>", {
          status: 200,
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
      )) as unknown as typeof fetch;
    const error = await failure(request(connection, "/api/cars.json"));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe("ApiError");
    expect((error as Error).message).toContain("login page");
  });

  test("maps a broken JSON body stream to ApiError", async () => {
    const broken = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"cars": ['));
        controller.error(new TypeError("terminated"));
      },
    });
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(broken, {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )) as unknown as typeof fetch;
    const error = await failure(request(connection, "/api/cars.json"));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).name).toBe("ApiError");
    expect((error as Error).message).toContain("did not answer");
  });

  test("parses valid JSON, keeps cancellation and 401 order in races", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(
        jsonResponse({ cars: [{ id: 1, name: "Demo", model: "Model 3" }] }),
      )) as unknown as typeof fetch;
    const controller = new AbortController();
    expect(
      await request(connection, "/api/cars.json", {
        signal: controller.signal,
      }),
    ).toEqual({ cars: [{ id: 1, name: "Demo", model: "Model 3" }] });

    const aborting = new AbortController();
    globalThis.fetch = ((_input: unknown, init?: { signal?: AbortSignal }) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
        );
      })) as unknown as typeof fetch;
    const racing = request(connection, "/api/cars.json", {
      signal: aborting.signal,
      timeoutMs: 5,
    });
    aborting.abort();
    expect(((await failure(racing)) as Error).name).toBe("AbortError");

    globalThis.fetch = (() =>
      Promise.resolve(
        jsonResponse({ error: "Sign in." }, 401),
      )) as unknown as typeof fetch;
    const signedOut = await failure(
      request(connection, "/api/cars.json", {
        signal: new AbortController().signal,
      }),
    );
    expect(signedOut).toBeInstanceOf(SignedOutError);
  });

  test("returns parsed JSON and handles empty responses", async () => {
    globalThis.fetch = (() =>
      Promise.resolve(jsonResponse({ cars: [] }))) as unknown as typeof fetch;
    const controller = new AbortController();
    expect(
      await request(connection, "/api/cars.json", {
        signal: controller.signal,
      }),
    ).toEqual({ cars: [] });
    controller.abort();
    globalThis.fetch = (() =>
      Promise.resolve(
        new Response(null, { status: 204 }),
      )) as unknown as typeof fetch;
    expect(await request(connection, "/api/cars.json")).toBeNull();
    globalThis.fetch = (() =>
      Promise.resolve(
        jsonResponse({ error: "Bad request." }, 400),
      )) as unknown as typeof fetch;
    const error = await failure(request(connection, "/api/cars.json"));
    expect(error).toBeInstanceOf(ApiError);
    expect((error as Error).message).toBe("Bad request.");
  });
});
