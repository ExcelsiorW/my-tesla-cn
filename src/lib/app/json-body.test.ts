import { describe, expect, test } from "bun:test";
import { readJsonBody } from "./json-body";

const encode = (text: string) => new TextEncoder().encode(text);

function jsonRequest(
  body: BodyInit | null,
  headers: Record<string, string> = {},
) {
  return new Request("https://tesla.example.com/api/app/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

describe("readJsonBody", () => {
  test("accepts a UTF-8 character split over chunks at the exact byte limit", async () => {
    const name = "车".repeat(1364) + "ab";
    const bytes = encode(JSON.stringify(name));
    expect(bytes.length).toBe(4096);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.subarray(0, 2));
        controller.enqueue(bytes.subarray(2));
        controller.close();
      },
    });
    const request = jsonRequest(body, {
      "Content-Type": "Application/JSON; charset=UTF-8",
      "Content-Length": "4096",
    });
    expect(await readJsonBody(request)).toBe(name);
  });

  test("counts bytes without a declared length", async () => {
    const request = jsonRequest(JSON.stringify("车".repeat(1365)));
    expect(await readJsonBody(request)).toBeUndefined();
  });

  test("cancels an oversized stream without waiting for its last chunk", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(4096));
        controller.enqueue(new Uint8Array(1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = jsonRequest(body, { "Content-Length": "2" });
    expect(await readJsonBody(request)).toBeUndefined();
    expect(cancelled).toBe(true);
    expect(request.body?.locked).toBe(false);
  });

  test("rejects invalid metadata before reading any bytes", async () => {
    for (const headers of [
      { "Content-Type": "application/jsonp" },
      { "Content-Length": "4097" },
      { "Content-Length": "-2" },
    ] as Record<string, string>[]) {
      const request = jsonRequest("{}", headers);
      expect(await readJsonBody(request)).toBeUndefined();
      expect(request.bodyUsed).toBe(false);
    }
  });

  test("rejects invalid, truncated and interrupted input", async () => {
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("Connection lost"));
      },
    });
    for (const request of [
      jsonRequest(null),
      jsonRequest("{"),
      jsonRequest(new Uint8Array([34, 255, 34])),
      jsonRequest("{}", { "Content-Length": "6" }),
      jsonRequest(broken),
    ]) {
      expect(await readJsonBody(request)).toBeUndefined();
    }
  });
});
