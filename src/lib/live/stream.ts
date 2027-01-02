const coalesceMs = 1_000;
const heartbeatMs = 25_000;
const encoder = new TextEncoder();

function statusEvent(connected: boolean): string {
  return `event: status\ndata: ${JSON.stringify({ connected })}\n\n`;
}

export function changeStream(
  signal: AbortSignal,
  subscribe: (
    notify: () => void,
    status: (connected: boolean) => void,
  ) => (() => void) | null,
  active: () => boolean,
  connected: () => boolean,
): ReadableStream<Uint8Array> | null {
  if (signal.aborted) return null;
  let notify = () => {};
  let updateStatus: (connected: boolean) => void = () => {};
  const unwatch = subscribe(
    () => notify(),
    (state) => updateStatus(state),
  );
  if (!unwatch) return null;

  let stop = unwatch;
  return new ReadableStream<Uint8Array>({
    start(controller) {
      let pending: ReturnType<typeof setTimeout> | undefined;
      const close = () => {
        stop();
        controller.close();
      };
      const send = (text: string) => {
        try {
          if ((controller.desiredSize ?? 0) > 0 && active()) {
            controller.enqueue(encoder.encode(text));
            return;
          }
        } catch {}
        close();
      };
      updateStatus = (state: boolean) => send(statusEvent(state));
      notify = () => {
        pending ??= setTimeout(() => {
          pending = undefined;
          send(`event: change\ndata: ${Date.now()}\n\n`);
        }, coalesceMs);
      };
      const heartbeat = setInterval(() => send(": alive\n\n"), heartbeatMs);
      stop = () => {
        notify = () => {};
        updateStatus = () => {};
        unwatch();
        clearInterval(heartbeat);
        clearTimeout(pending);
        signal.removeEventListener("abort", close);
      };
      signal.addEventListener("abort", close, { once: true });
      controller.enqueue(encoder.encode("retry: 5000\n\n"));
      controller.enqueue(encoder.encode(statusEvent(connected())));
    },
    cancel() {
      stop();
    },
  });
}
