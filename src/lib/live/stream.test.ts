import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { changeStream } from "./stream";

function open(active: () => boolean = () => true) {
  const request = new AbortController();
  let change = () => {};
  const unwatch = jest.fn();
  const stream = changeStream(
    request.signal,
    (notify) => {
      change = notify;
      return unwatch;
    },
    active,
  );
  const reader = stream!.getReader();
  const read = async () => {
    const { value, done } = await reader.read();
    return done ? null : new TextDecoder().decode(value);
  };
  return { request, reader, change, unwatch, read };
}

beforeEach(() => {
  jest.useFakeTimers({ now: 0 });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("changeStream", () => {
  test("skips aborted requests and disabled feeds", () => {
    const subscribe = jest.fn(() => null);
    expect(changeStream(AbortSignal.abort(), subscribe, () => true)).toBeNull();
    expect(subscribe).not.toHaveBeenCalled();
    expect(
      changeStream(new AbortController().signal, subscribe, () => true),
    ).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("checks the session once per change signal and sends no values", async () => {
    const active = jest.fn(() => true);
    const { read, reader, unwatch, change } = open(active);
    expect(await read()).toBe("retry: 5000\n\n");
    change();
    change();
    jest.advanceTimersByTime(1_000);
    expect(await read()).toBe("event: change\ndata: 1000\n\n");
    expect(active).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(24_000);
    expect(await read()).toBe(": alive\n\n");
    change();
    await reader.cancel();
    expect(unwatch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("stops a pending notification if the session was revoked", async () => {
    let active = true;
    const { read, unwatch, change } = open(() => active);
    await read();
    change();
    active = false;
    jest.advanceTimersByTime(1_000);
    expect(await read()).toBeNull();
    expect(unwatch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("closes an idle stream when the session cannot be verified", async () => {
    const { read, unwatch } = open(() => {
      throw new Error("Store unavailable");
    });
    await read();
    jest.advanceTimersByTime(25_000);
    expect(await read()).toBeNull();
    expect(unwatch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("clears pending changes on abort and limits the queue for a slow reader", async () => {
    const first = open();
    await first.read();
    first.change();
    first.request.abort();
    expect(await first.read()).toBeNull();
    expect(first.unwatch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    const slow = open();
    slow.change();
    jest.advanceTimersByTime(1_000);
    expect(slow.unwatch).toHaveBeenCalledTimes(1);
    expect(await slow.read()).toBe("retry: 5000\n\n");
    expect(await slow.read()).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });
});
