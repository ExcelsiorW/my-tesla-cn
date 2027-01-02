import { describe, expect, test } from "bun:test";
import {
  initialLiveStreamSnapshot,
  parseMqttStatus,
  reduceLiveStream,
  type LiveStreamSnapshot,
} from "./live-stream-machine";

function run(
  snapshot: LiveStreamSnapshot,
  action: Parameters<typeof reduceLiveStream>[1],
) {
  return reduceLiveStream(snapshot, action);
}

describe("live stream state machine", () => {
  test("starts disconnected and keeps idle pages out of explicit offline", () => {
    const started = run(initialLiveStreamSnapshot, { type: "start" });
    expect(started.report).toBe("disconnected");
    expect(started.refresh).toBe(false);
    const stopped = run(started.snapshot, { type: "stop" });
    expect(stopped.snapshot.state).toBe("idle");
    expect(stopped.report).toBeNull();
  });

  test("reports explicit MQTT offline and refreshes once on recovery", () => {
    const initial = run(initialLiveStreamSnapshot, {
      type: "status",
      data: JSON.stringify({ connected: true }),
    });
    expect(initial.snapshot.state).toBe("mqtt-live");
    expect(initial.report).toBe("mqtt-live");
    expect(initial.refresh).toBe(false);

    const offline = run(initial.snapshot, {
      type: "status",
      data: JSON.stringify({ connected: false }),
    });
    expect(offline.snapshot.state).toBe("sse-only");
    expect(offline.report).toBe("sse-only");
    expect(offline.refresh).toBe(false);

    const repeated = run(offline.snapshot, {
      type: "status",
      data: JSON.stringify({ connected: false }),
    });
    expect(repeated.refresh).toBe(false);

    const recovered = run(offline.snapshot, {
      type: "status",
      data: JSON.stringify({ connected: true }),
    });
    expect(recovered.snapshot.state).toBe("mqtt-live");
    expect(recovered.report).toBe("mqtt-live");
    expect(recovered.refresh).toBe(true);

    const steady = run(recovered.snapshot, {
      type: "status",
      data: JSON.stringify({ connected: true }),
    });
    expect(steady.refresh).toBe(false);
  });

  test("ignores malformed status payloads", () => {
    expect(parseMqttStatus("not json")).toBeNull();
    expect(parseMqttStatus(JSON.stringify({ connected: "yes" }))).toBeNull();
    expect(parseMqttStatus(JSON.stringify({ connected: true }))).toBe(true);
    const snapshot = {
      state: "mqtt-live" as const,
      mqtt: true,
      dropped: false,
    };
    const ignored = run(snapshot, { type: "status", data: "{}" });
    expect(ignored.snapshot).toBe(snapshot);
    expect(ignored.report).toBeNull();
  });

  test("reports a closed 204 or errored stream and refreshes once after reopening", () => {
    const started = run(initialLiveStreamSnapshot, { type: "start" });
    const closed = run(started.snapshot, { type: "error" });
    expect(closed.snapshot).toMatchObject({
      state: "disconnected",
      dropped: true,
      mqtt: null,
    });
    expect(closed.report).toBe("disconnected");
    expect(closed.refresh).toBe(false);

    const reopened = run(closed.snapshot, { type: "open" });
    expect(reopened.snapshot.dropped).toBe(false);
    expect(reopened.refresh).toBe(true);
    expect(reopened.report).toBeNull();

    const status = run(reopened.snapshot, {
      type: "status",
      data: JSON.stringify({ connected: true }),
    });
    expect(status.refresh).toBe(false);
    expect(status.snapshot.state).toBe("mqtt-live");

    const healthyOpen = run(status.snapshot, { type: "open" });
    expect(healthyOpen.refresh).toBe(false);
  });
});
