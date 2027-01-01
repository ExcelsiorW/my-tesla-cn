import type { CustomAlertRule, CustomAlertEvent } from "@contract";
import { test, expect } from "bun:test";
import { customAlertsPage, customAlertPreview } from "./responses";
const rule: CustomAlertRule = {
  id: "rule-1",
  carId: 1,
  kind: "parking",
  enabled: false,
  enabledAt: null,
  deviceIds: [],
  quietStart: null,
  quietEnd: null,
  cooldownMinutes: 60,
  parkingMode: "historical",
  parkingHours: 12,
  parkingLoss: 3,
};
const page = {
  available: true,
  reason: null,
  timeZone: "UTC",
  devices: [],
  rules: [rule],
  history: [],
};
const event: CustomAlertEvent = {
  key: "parking:1",
  kind: "parking",
  occurredAt: "2026-12-03T02:00:00Z",
  detectedAt: "2026-12-03T02:03:00Z",
  day: "2026-12-03",
  driveId: null,
  detail: "12 h",
};
test("validates rule settings, time zone and history before rendering", () => {
  expect(customAlertsPage(page)).toEqual(page);
  expect(customAlertsPage({ ...page, timeZone: "bad-zone" })).toBeNull();
  expect(
    customAlertsPage({ ...page, rules: [{ ...rule, quietStart: "18:90" }] }),
  ).toBeNull();
  expect(
    customAlertsPage({
      ...page,
      history: [{ ...event, ruleId: "id", deviceId: "d", status: "sent" }],
    }),
  ).not.toBeNull();
  expect(customAlertsPage({ ...page, history: [event] })).toBeNull();
});
test("rejects malformed alert preview record targets", () => {
  const preview = {
    events: [event],
    notifications: 0,
    sampleCount: 1,
    insufficient: false,
  };
  expect(customAlertPreview(preview)).toEqual(preview);
  expect(
    customAlertPreview({
      ...preview,
      events: [{ ...event, day: "https://example.org" }],
    }),
  ).toBeNull();
});
