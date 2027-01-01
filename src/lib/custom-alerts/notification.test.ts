import { expect, test } from "bun:test";
import { alertMessage } from "./notification";
import type { EngineHistory } from "./engine";
import type { PushDevice } from "../push/devices";

const event: EngineHistory = {
  key: "commute:outbound:42",
  kind: "commute",
  occurredAt: "2026-12-31T04:00:00Z",
  detectedAt: "2026-12-31T04:02:00Z",
  detail: "6 kWh",
  day: "2026-12-31",
  driveId: 42,
  userId: "owner",
  carId: 1,
  ruleId: "rule",
  deviceId: "phone",
  status: "attempting",
};
const device: PushDevice = {
  token: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
  events: [],
  custom: true,
  updatedAt: "2026-12-31T00:00:00Z",
  sessionId: "phone",
};

test("pushes use the phone language and a typed destination and channel", () => {
  const english = alertMessage(event, device, "Asia/Shanghai");
  const chinese = alertMessage(
    event,
    { ...device, language: "zh-CN" },
    "Asia/Shanghai",
  );
  expect(english.title).toBe("Commute energy alert");
  expect(english.body).toContain("Occurred");
  expect(chinese.title).toBe("通勤能耗提醒");
  expect(chinese.body).toContain("发生于");
  expect(chinese.body).toContain("6 kWh");
  expect(chinese.data).toMatchObject({
    event: "custom",
    carId: 1,
    url: "/drives/record",
    driveId: 42,
  });
  expect(chinese.channelId).toBe("custom");
  expect(
    alertMessage({ ...event, kind: "parking", driveId: null }, device, "UTC")
      .data.url,
  ).toBe("/drives/timeline");
});
