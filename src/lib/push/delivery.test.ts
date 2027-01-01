import { describe, expect, test } from "bun:test";
import { deliverBatches } from "./delivery";
import {
  alertMessages,
  testMessage,
  type PushDevice,
  type PushTicket,
} from "./devices";

const device: PushDevice = {
  token: "ExpoPushToken[abcdefghijk]",
  events: ["tire-warning"],
  updatedAt: "2026-10-17T12:00:00.000Z",
  sessionId: "s1",
  registrationId: "r1",
};
const message = testMessage(device.token);
const rejected: PushTicket = {
  status: "error",
  message: "gone",
  details: { error: "DeviceNotRegistered" },
};

describe("deliverBatches", () => {
  test("rereads registrations only after the first batch and skips changed devices", async () => {
    const recipients = ["same", "removed", "rotated", "muted", "replaced"].map(
      (name) => ({
        ...device,
        token: `ExpoPushToken[device_${name}]`,
      }),
    );
    const [same, , rotated, muted, replaced] = recipients;
    const alerts = alertMessages(recipients, 1, [
      { event: "tire-warning", body: "Check tires" },
    ]);
    const messages = [...Array.from({ length: 100 }, () => message), ...alerts];
    const calls: string[] = [];
    await deliverBatches(messages, [device, ...recipients], {
      activeSessions: () => () => true,
      readRegistrations: async () => {
        calls.push("read");
        return [
          { ...same },
          { ...rotated, token: "ExpoPushToken[new_device_token]" },
          { ...muted, events: ["left-unlocked"] },
          { ...replaced, registrationId: "r2" },
        ];
      },
      send: async (batch) => {
        if (calls.length) expect(batch).toEqual([alerts[0]]);
        calls.push(`send ${batch.length}`);
        return batch.map(() => ({ status: "ok", id: "ticket" }));
      },
      removeDevices: async () => {},
    });
    expect(calls).toEqual(["send 100", "read", "send 1"]);
  });

  test.each(["send", "read"])(
    "drops remaining alerts after a broker disconnect during %s",
    async (during) => {
      const broker = new AbortController();
      const sizes: number[] = [];
      await deliverBatches(
        Array.from({ length: 101 }, () => message),
        [device],
        {
          connection: broker.signal,
          readRegistrations: async () => {
            if (during === "read") broker.abort();
            return [device];
          },
          activeSessions: () => () => true,
          send: async (batch) => {
            sizes.push(batch.length);
            if (during === "send") broker.abort();
            return batch.map(() => ({ status: "ok", id: "ticket" }));
          },
          removeDevices: async () => {},
        },
      );
      expect(sizes).toEqual([100]);
    },
  );

  test("checks sessions again after awaiting each batch", async () => {
    let active = true;
    const sizes: number[] = [];
    const messages = Array.from({ length: 101 }, () => message);
    await deliverBatches(messages, [device], {
      readRegistrations: async () => [device],
      activeSessions: () => {
        const snapshot = active;
        return () => snapshot;
      },
      send: async (batch) => {
        sizes.push(batch.length);
        expect(batch[0]).toEqual(message);
        active = false;
        return batch.map(() => ({ status: "ok", id: "ticket" }));
      },
      removeDevices: async () => {},
    });
    expect(sizes).toEqual([100]);
  });

  test("skips missing or revoked recipients", async () => {
    const sent = await deliverBatches(
      [message, testMessage("unknown")],
      [device],
      {
        readRegistrations: async () => [device],
        activeSessions: () => () => false,
        send: async () => {
          throw new Error("unexpected delivery");
        },
        removeDevices: async () => {},
      },
    );
    expect(sent).toBe(false);
  });

  test("surfaces rejected tickets and expires only their matching snapshots", async () => {
    const removed: PushDevice[] = [];
    const other = {
      ...device,
      token: "ExpoPushToken[otherdevice]",
      sessionId: "s2",
    };
    await expect(
      deliverBatches([testMessage(other.token), message], [other, device], {
        readRegistrations: async () => [other, device],
        activeSessions: () => (id) => id === device.sessionId,
        send: async () => [rejected],
        removeDevices: async (devices) => {
          removed.push(...devices);
        },
      }),
    ).rejects.toThrow("rejected");
    expect(removed).toEqual([device]);
  });

  test("refuses mismatched ticket counts without deleting registrations", async () => {
    await expect(
      deliverBatches([message], [device], {
        readRegistrations: async () => [device],
        activeSessions: () => () => true,
        send: async () => [rejected, rejected],
        removeDevices: async () => {
          throw new Error("unexpected cleanup");
        },
      }),
    ).rejects.toThrow("invalid tickets");
  });
});
