import {
  deadTokens,
  sameRegistration,
  type PushDevice,
  type PushMessage,
  type PushTicket,
} from "./devices";

const batchSize = 100;

type Delivery = {
  connection?: AbortSignal;
  activeSessions: () => (id: string) => boolean;
  readRegistrations: () => Promise<PushDevice[]>;
  send: (batch: PushMessage[]) => Promise<PushTicket[] | undefined>;
  removeDevices: (rejected: PushDevice[]) => Promise<void>;
  onAccepted?: (message: PushMessage) => void;
};

function byToken(devices: PushDevice[]) {
  return new Map(devices.map((entry) => [entry.token, entry]));
}

export async function deliverBatches(
  messages: PushMessage[],
  devices: PushDevice[],
  delivery: Delivery,
): Promise<boolean> {
  const snapshots = byToken(devices);
  const dead = new Set<string>();
  let sent = false;
  let failed = false;
  try {
    for (let start = 0; start < messages.length; start += batchSize) {
      if (delivery.connection?.aborted) break;
      const current =
        start === 0 ? snapshots : byToken(await delivery.readRegistrations());
      if (delivery.connection?.aborted) break;
      const active = delivery.activeSessions();
      const batch = messages
        .slice(start, start + batchSize)
        .filter(({ to }) => {
          const device = current.get(to);
          return (
            device?.sessionId &&
            !dead.has(to) &&
            (current === snapshots ||
              sameRegistration(device, snapshots.get(to))) &&
            active(device.sessionId)
          );
        });
      if (!batch.length) continue;
      const tickets = await delivery.send(batch);
      if (
        !Array.isArray(tickets) ||
        tickets.length !== batch.length ||
        tickets.some(
          (ticket) => ticket?.status !== "ok" && ticket?.status !== "error",
        )
      ) {
        throw new Error("the Expo push service returned invalid tickets");
      }
      batch.forEach((message, index) => {
        if (tickets[index]?.status === "ok") delivery.onAccepted?.(message);
      });
      sent = true;
      if (tickets.some((ticket) => ticket.status === "error")) failed = true;
      for (const token of deadTokens(batch, tickets)) dead.add(token);
    }
  } finally {
    if (dead.size) {
      await delivery.removeDevices(
        devices.filter((entry) => dead.has(entry.token)),
      );
    }
  }
  if (failed) throw new Error("the Expo push service rejected an alert");
  return sent;
}
