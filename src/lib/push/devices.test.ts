import { describe, expect, test } from "bun:test";
import {
  alertMessages,
  alertUrl,
  deadTokens,
  isPushToken,
  parseDevice,
  parseDevices,
  withDevice,
  withoutRejectedDevices,
  type PushDevice,
} from "./devices";

const token = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]";
const other = "ExponentPushToken[yyyyyyyyyyyyyyyyyyyyyy]";
const now = new Date("2026-10-17T12:00:00.000Z");

function device(events: PushDevice["events"], to = token): PushDevice {
  return { token: to, events, updatedAt: now.toISOString(), sessionId: null };
}

describe("parseDevice", () => {
  test("takes a token and known events", () => {
    expect(
      parseDevice(
        { token, events: ["charging-complete", "charging-complete"] },
        now,
      ),
    ).toEqual(device(["charging-complete"]));
  });

  test("keeps the session that registered the phone", () => {
    expect(
      parseDevice({ token, events: ["charging-complete"] }, now, "s1")
        ?.sessionId,
    ).toBe("s1");
    expect(
      parseDevices({
        devices: [{ token, events: ["charging-complete"], sessionId: "s1" }],
      })[0]?.sessionId,
    ).toBe("s1");
  });

  test("retains custom-only registrations independently of native alert choices", () => {
    const saved = parseDevice(
      { token, events: [], custom: true, language: "zh-CN" },
      now,
      "s1",
    );
    if (!saved) throw new Error("Expected a custom alert registration.");
    expect(saved).toMatchObject({
      events: [],
      custom: true,
      language: "zh-CN",
      sessionId: "s1",
    });
    expect(parseDevices({ devices: [saved] })).toEqual([saved]);
  });

  test("refuses unknown events and other tokens", () => {
    expect(parseDevice({ token, events: ["sentry"] }, now)).toBeNull();
    expect(parseDevice({ token: "abc", events: [] }, now)).toBeNull();
    expect(parseDevice({ token, events: "all" }, now)).toBeNull();
    expect(parseDevice(null, now)).toBeNull();
  });
});

describe("isPushToken", () => {
  test("accepts both Expo token prefixes", () => {
    expect(isPushToken(token)).toBe(true);
    expect(isPushToken("ExpoPushToken[abcdefghij12]")).toBe(true);
    expect(isPushToken("ExponentPushToken[a b]")).toBe(false);
  });
});

describe("parseDevices", () => {
  test("keeps the valid devices of a stored file", () => {
    expect(
      parseDevices({
        version: 1,
        devices: [device(["tire-warning"]), { token: "bad", events: [] }, null],
      }),
    ).toEqual([device(["tire-warning"])]);
    expect(parseDevices(null)).toEqual([]);
  });
});

describe("withDevice", () => {
  const script = { id: "s1", kind: "device", platform: "script" } as const;
  const phone = { id: "s2", kind: "device", platform: "ios" } as const;
  const first = { ...device(["tire-warning"]), sessionId: script.id };
  const second = { ...device(["tire-warning"], other), sessionId: script.id };
  const updated = device(["left-unlocked"]);

  test("replaces a token, and drops it without events", () => {
    const list = [first, second];
    expect(withDevice(list, script, updated)).toEqual([
      second,
      { ...updated, sessionId: script.id },
    ]);
    expect(withDevice(list, script, device([]))).toEqual([second]);
    expect(withDevice(list, script, token)).toEqual([second]);
  });

  test("does not overwrite or delete another active registration", () => {
    expect(withDevice([first], phone, updated)).toBeNull();
    expect(withDevice([first], phone, device([]))).toBeNull();
    expect(withDevice([first], phone, token)).toBeNull();
  });

  test("keeps only the new token of a paired phone", () => {
    const old = { ...second, sessionId: phone.id };
    const fresh = { ...updated, sessionId: phone.id };
    expect(withDevice([old], phone, updated)).toEqual([fresh]);
    expect(withDevice([fresh], phone, other)).toEqual([fresh]);
  });

  test("replaces a phone registration when only custom alerts are enabled", () => {
    const old = { ...second, sessionId: phone.id };
    const custom = { ...device([]), custom: true };
    expect(withDevice([old], phone, custom)).toEqual([
      { ...custom, sessionId: phone.id },
    ]);
    expect(
      withDevice([{ ...custom, sessionId: phone.id }], phone, device([])),
    ).toEqual([]);
  });

  test("still supports distinct registrations for a browser session", () => {
    const web = { id: "s1", kind: "web", platform: null } as const;
    expect(withDevice([second], web, updated)).toEqual([
      second,
      { ...updated, sessionId: web.id },
    ]);
  });
});

describe("withoutRejectedDevices", () => {
  const first = { ...device(["left-unlocked"]), sessionId: "s1" };

  test("only removes the registration whose ticket was rejected", () => {
    expect(withoutRejectedDevices([first], [{ ...first }])).toEqual([]);
    for (const newer of [
      { ...first, sessionId: "s2" },
      { ...first, updatedAt: new Date(now.getTime() + 1).toISOString() },
      { ...first, token: other },
    ]) {
      const list = [newer];
      expect(withoutRejectedDevices(list, [first])).toBe(list);
    }
  });

  test("preserves a replacement within the same millisecond", () => {
    const rejected = { ...first, registrationId: "r1" };
    const updated = { ...first, registrationId: "r2" };
    const list = parseDevices({ devices: [updated] });
    expect(withoutRejectedDevices(list, [rejected])).toEqual([updated]);
    expect(withoutRejectedDevices(list, [updated])).toEqual([]);
    expect(parseDevice(updated, now, "s1")).toEqual(first);
  });
});

describe("alertMessages", () => {
  test("sends each alert to the devices that chose it", () => {
    const messages = alertMessages(
      [device(["charging-complete"]), device(["tire-warning"], other)],
      2,
      [{ event: "charging-complete", body: "Rika reached 80%." }],
    );
    expect(messages).toEqual([
      {
        to: token,
        title: "Charging complete",
        body: "Rika reached 80%.",
        data: { event: "charging-complete", carId: 2, url: "/charging" },
        sound: "default",
        priority: "high",
        channelId: "charging-complete",
      },
    ]);
  });
});

describe("alertUrl", () => {
  test("opens Charging for a charge alert and Overview for the others", () => {
    expect(alertUrl("charging-stopped")).toBe("/charging");
    expect(alertUrl("left-unlocked")).toBe("/");
  });
});

describe("deadTokens", () => {
  test("names the tokens that Expo no longer knows", () => {
    const messages = alertMessages(
      [device(["tire-warning"]), device(["tire-warning"], other)],
      1,
      [{ event: "tire-warning", body: "Check the tires." }],
    );
    expect(
      deadTokens(messages, [
        { status: "ok", id: "1" },
        {
          status: "error",
          message: "gone",
          details: { error: "DeviceNotRegistered" },
        },
      ]),
    ).toEqual([other]);
  });
});

describe("notification languages", () => {
  test("keeps old registrations English and restores an explicit Chinese choice", () => {
    const old = parseDevice({ token, events: ["charging-complete"] }, now)!;
    const chinese = parseDevice(
      { token: other, events: ["charging-complete"], language: "zh-CN" },
      now,
    )!;
    expect(old.language).toBeUndefined();
    expect(parseDevices({ devices: [old, chinese] })[1]?.language).toBe(
      "zh-CN",
    );
    expect(
      parseDevice(
        { token: other, events: ["charging-complete"], language: "en" },
        now,
      )?.language,
    ).toBeUndefined();
  });

  test("renders each phone's language without translating car names", () => {
    const alerts = [
      {
        event: "charging-complete" as const,
        body: "Battery reached 80%.",
        message: {
          key: "{0} reached {1}.",
          values: ["Battery", "80%"],
          translate: [1],
        },
      },
    ];
    const messages = alertMessages(
      [
        device(["charging-complete"]),
        { ...device(["charging-complete"], other), language: "zh-CN" },
      ],
      2,
      alerts,
    );
    expect(messages.map(({ title, body }) => ({ title, body }))).toEqual([
      { title: "Charging complete", body: "Battery reached 80%." },
      { title: "充电完成", body: "Battery 已充至 80%。" },
    ]);
    expect(
      alertMessages(
        [{ ...device(["charging-complete"]), language: "zh-CN" }],
        2,
        [{ event: "charging-complete", body: "Unknown legacy message" }],
      )[0]?.body,
    ).toBe("Unknown legacy message");
  });
});
