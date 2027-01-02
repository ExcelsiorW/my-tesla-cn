import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
import { changeStream } from "./stream";

function open(active: () => boolean = () => true, connected = () => true) {
  const request = new AbortController();
  let change = () => {};
  let setStatus: (connected: boolean) => void = () => {};
  const unwatch = jest.fn();
  const stream = changeStream(
    request.signal,
    (notify, status) => {
      change = notify;
      setStatus = status;
      return unwatch;
    },
    active,
    connected,
  );
  const reader = stream!.getReader();
  const read = async () => {
    const { value, done } = await reader.read();
    return done ? null : new TextDecoder().decode(value);
  };
  return {
    request,
    reader,
    unwatch,
    read,
    change: () => change(),
    setStatus: (value: boolean) => setStatus(value),
  };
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
    expect(
      changeStream(
        AbortSignal.abort(),
        subscribe,
        () => true,
        () => false,
      ),
    ).toBeNull();
    expect(subscribe).not.toHaveBeenCalled();
    expect(
      changeStream(
        new AbortController().signal,
        subscribe,
        () => true,
        () => false,
      ),
    ).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });

  test("reports the current connection state before any change", async () => {
    const { read, reader } = open(
      () => true,
      () => false,
    );
    expect(await read()).toBe("retry: 5000\n\n");
    expect(await read()).toBe('event: status\ndata: {"connected":false}\n\n');
    await reader.cancel();
  });

  test("checks the session once per change signal and sends no values", async () => {
    const active = jest.fn(() => true);
    const { read, reader, unwatch, change, setStatus } = open(active);
    expect(await read()).toBe("retry: 5000\n\n");
    expect(await read()).toBe('event: status\ndata: {"connected":true}\n\n');
    change();
    change();
    jest.advanceTimersByTime(1_000);
    expect(await read()).toBe("event: change\ndata: 1000\n\n");
    expect(active).toHaveBeenCalledTimes(1);
    setStatus(false);
    expect(await read()).toBe('event: status\ndata: {"connected":false}\n\n');
    setStatus(true);
    expect(await read()).toBe('event: status\ndata: {"connected":true}\n\n');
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
    await read();
    jest.advanceTimersByTime(25_000);
    expect(await read()).toBeNull();
    expect(unwatch).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("clears pending changes on abort and limits the queue for a slow reader", async () => {
    const first = open();
    await first.read();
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
    expect(await slow.read()).toBe(
      'event: status\ndata: {"connected":true}\n\n',
    );
    expect(await slow.read()).toBeNull();
    expect(jest.getTimerCount()).toBe(0);
  });
});
