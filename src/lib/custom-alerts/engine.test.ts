import { expect, test } from "bun:test";
import {
  advanceAlerts,
  compactAlertHistory,
  type OwnedAlertRule,
} from "./engine";
import type { AlertEvent } from "./model";

const rule: OwnedAlertRule = {
  userId: "owner",
  id: "r1",
  carId: 1,
  kind: "parking",
  enabled: true,
  enabledAt: "2026-12-01T00:00:00Z",
  deviceIds: ["phone"],
  quietStart: "22:00",
  quietEnd: "07:00",
  cooldownMinutes: 60,
  parkingMode: "threshold",
  parkingHours: 12,
  parkingLoss: 3,
};
const event: AlertEvent = {
  key: "stop-1",
  kind: "parking",
  occurredAt: "2026-12-30T23:00:00Z",
  detectedAt: "2026-12-30T23:00:00Z",
  detail: "4%",
  day: "2026-12-30",
  driveId: null,
};
const devices = new Set(["phone"]);

test("quiet periods retain first detection and revoke pending messages when the phone disappears", () => {
  const first = advanceAlerts(
    rule,
    [event],
    [],
    new Date("2026-12-30T23:00:00Z"),
    "UTC",
    devices,
  );
  expect(first.history[0].status).toBe("pending");
  const updated = {
    ...event,
    occurredAt: "2026-12-31T01:00:00Z",
    detail: "5%",
  };
  const later = advanceAlerts(
    rule,
    [updated],
    first.history,
    new Date("2026-12-31T01:00:00Z"),
    "UTC",
    devices,
  );
  expect(later.history[0].occurredAt).toBe(event.occurredAt);
  expect(new Date(later.history[0].detectedAt).getTime()).toBe(
    new Date(event.detectedAt).getTime(),
  );
  const removed = advanceAlerts(
    rule,
    [updated],
    later.history,
    new Date("2026-12-31T08:00:00Z"),
    "UTC",
    new Set(),
  );
  expect(removed.history[0].status).toBe("recovered");
  expect(removed.send).toHaveLength(0);
});

test("rechecks recovery, sends once after quiet hours, and survives a restart", () => {
  const pending = advanceAlerts(
    rule,
    [event],
    [],
    new Date("2026-12-30T23:00:00Z"),
    "UTC",
    devices,
  );
  expect(
    advanceAlerts(
      rule,
      [],
      pending.history,
      new Date("2026-12-31T07:00:00Z"),
      "UTC",
      devices,
    ).history[0].status,
  ).toBe("recovered");
  const sent = advanceAlerts(
    rule,
    [event],
    pending.history,
    new Date("2026-12-31T07:00:00Z"),
    "UTC",
    devices,
  );
  expect(sent.send).toHaveLength(1);
  expect(sent.history[0].status).toBe("attempting");
  const restarted = advanceAlerts(
    rule,
    [event],
    JSON.parse(JSON.stringify(sent.history)),
    new Date("2026-12-31T08:00:00Z"),
    "UTC",
    devices,
  );
  expect(restarted.send).toHaveLength(0);
});

test("a broker outage shared by cars sends once per phone", () => {
  const first = {
    ...rule,
    kind: "connection" as const,
    quietStart: null,
    quietEnd: null,
  };
  const outage = {
    ...event,
    kind: "connection" as const,
    key: "connection:123",
  };
  const result = advanceAlerts(
    first,
    [outage],
    [],
    new Date("2026-12-31T08:00:00Z"),
    "UTC",
    devices,
  );
  const other = advanceAlerts(
    { ...first, id: "r2", carId: 2 },
    [outage],
    result.history,
    new Date("2026-12-31T08:00:00Z"),
    "UTC",
    devices,
  );
  expect(other.send).toHaveLength(0);
  expect(other.history.at(-1)?.status).toBe("cooldown");
});

test("coalesces multiple still-active quiet-period events into one delivery", () => {
  const first = { ...rule, kind: "commute" as const, cooldownMinutes: 120 };
  const a = { ...event, kind: "commute" as const, key: "outbound" };
  const b = { ...a, key: "return", occurredAt: "2026-12-30T23:01:00Z" };
  const pending = advanceAlerts(
    first,
    [a, b],
    [],
    new Date("2026-12-30T23:02:00Z"),
    "UTC",
    devices,
  );
  const released = advanceAlerts(
    first,
    [a, b],
    pending.history,
    new Date("2026-12-31T07:00:00Z"),
    "UTC",
    devices,
  );
  expect(released.send).toHaveLength(1);
  expect(released.send[0].key).toBe("return");
});

test("quiet hours defer events even when the previous alert is still cooling down", () => {
  const previous = {
    ...event,
    key: "stop-0",
    userId: "owner",
    carId: 1,
    ruleId: "r1",
    deviceId: "phone",
    status: "sent" as const,
    sentAt: "2026-12-30T22:30:00Z",
  };
  const first = advanceAlerts(
    rule,
    [event],
    [previous],
    new Date("2026-12-30T23:00:00Z"),
    "UTC",
    devices,
  );
  expect(first.history.at(-1)?.status).toBe("pending");
  const same = advanceAlerts(
    rule,
    [event],
    first.history,
    new Date("2026-12-30T23:01:00Z"),
    "UTC",
    devices,
  );
  expect(same.changed).toBe(false);
  expect(same.history).toBe(first.history);
  const released = advanceAlerts(
    rule,
    [event],
    same.history,
    new Date("2026-12-31T07:00:00Z"),
    "UTC",
    devices,
  );
  expect(released.send).toHaveLength(1);
});

test("cooldown is checked again after quiet hours end", () => {
  const previous = {
    ...event,
    key: "stop-0",
    userId: "owner",
    carId: 1,
    ruleId: "r1",
    deviceId: "phone",
    status: "sent" as const,
    sentAt: "2026-12-31T06:45:00Z",
  };
  const pending = advanceAlerts(
    rule,
    [event],
    [previous],
    new Date("2026-12-31T06:50:00Z"),
    "UTC",
    devices,
  );
  expect(pending.history.at(-1)?.status).toBe("pending");
  const released = advanceAlerts(
    rule,
    [event],
    pending.history,
    new Date("2026-12-31T07:00:00Z"),
    "UTC",
    devices,
  );
  expect(released.send).toHaveLength(0);
  expect(released.history.at(-1)?.status).toBe("cooldown");
});

test("editing an enabled condition cancels pending events from before the change", () => {
  const pending = advanceAlerts(
    rule,
    [event],
    [],
    new Date("2026-12-30T23:00:00Z"),
    "UTC",
    devices,
  );
  const edited = { ...rule, enabledAt: "2026-12-31T06:00:00Z", parkingLoss: 4 };
  const result = advanceAlerts(
    edited,
    [event],
    pending.history,
    new Date("2026-12-31T07:00:00Z"),
    "UTC",
    devices,
  );
  expect(result.history[0].status).toBe("recovered");
  expect(result.send).toHaveLength(0);
});

test("history compaction preserves active event identity and its last cooldown", () => {
  const sent = {
    ...event,
    userId: "owner",
    carId: 1,
    ruleId: "r1",
    deviceId: "phone",
    status: "sent" as const,
    sentAt: "2026-12-30T23:00:00Z",
  };
  const filler = Array.from({ length: 10_000 }, (_, index) => ({
    ...sent,
    key: `other-${index}`,
    userId: "other",
  }));
  const compacted = compactAlertHistory([sent, ...filler], [rule]);
  expect(compacted).toContain(sent);
  expect(compacted).toHaveLength(10_001);
  expect(
    advanceAlerts(
      rule,
      [event],
      compacted,
      new Date("2026-12-31T07:00:00Z"),
      "UTC",
      devices,
    ).send,
  ).toHaveLength(0);
});

test("overlapping rules share event identity within a car and phone only", () => {
  const now = new Date("2026-12-31T08:00:00Z");
  for (const kind of ["parking", "charging", "commute"] as const) {
    const events = [{ ...event, kind }];
    const first = advanceAlerts(
      { ...rule, kind },
      events,
      [],
      now,
      "UTC",
      devices,
    );
    const second = { ...rule, kind, id: "r2", deviceIds: ["phone", "another"] };
    const other = advanceAlerts(
      second,
      events,
      first.history,
      now,
      "UTC",
      new Set(second.deviceIds),
    );
    expect(other.send.map((s) => s.deviceId)).toEqual(["another"]);
    const otherCar = advanceAlerts(
      { ...second, carId: 2 },
      events,
      first.history,
      now,
      "UTC",
      devices,
    );
    expect(otherCar.send).toHaveLength(1);
  }
});

test("a final parking reading can trigger once but cannot revive a deferred alert", () => {
  const after = new Date("2026-12-31T08:00:00Z");
  const quiet = new Date(event.detectedAt);
  const completed = new Set([event.key]);
  const pending = advanceAlerts(rule, [event], [], quiet, "UTC", devices);
  const recovered = advanceAlerts(
    rule,
    [event],
    pending.history,
    after,
    "UTC",
    devices,
    completed,
  );
  expect(recovered.history[0].status).toBe("recovered");
  expect(recovered.send).toHaveLength(0);
  expect(
    advanceAlerts(rule, [event], [], quiet, "UTC", devices, completed)
      .history[0].status,
  ).toBe("recovered");
  const detected = advanceAlerts(
    rule,
    [event],
    [],
    after,
    "UTC",
    devices,
    completed,
  );
  expect(detected.send).toHaveLength(1);
  expect(
    advanceAlerts(
      rule,
      [event],
      detected.history,
      after,
      "UTC",
      devices,
      completed,
    ).send,
  ).toHaveLength(0);
});
