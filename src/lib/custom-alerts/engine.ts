import {
  quietNow,
  type AlertEvent,
  type AlertHistory,
  type AlertRule,
} from "./model";

export type EngineHistory = AlertHistory & {
  userId: string;
  carId: number;
  sentAt?: string;
};
export type OwnedAlertRule = AlertRule & { userId: string };

export function compactAlertHistory(
  history: EngineHistory[],
  rules: OwnedAlertRule[],
): EngineHistory[] {
  const limit = 10_000;
  if (history.length <= limit) return history;
  const ruleKeys = new Set(
    rules.map((rule) => JSON.stringify([rule.userId, rule.id, rule.carId])),
  );
  const latest = new Map<string, { index: number; at: number }>();
  const keep = new Set<number>();
  const remember = (key: string, index: number, at: number) => {
    const existing = latest.get(key);
    if (!existing || at >= existing.at) latest.set(key, { index, at });
  };
  history.forEach((item, index) => {
    const ruleKey = JSON.stringify([item.userId, item.ruleId, item.carId]);
    const branch =
      item.kind === "commute"
        ? item.key.split(":").slice(0, 2).join(":")
        : item.kind;
    if (ruleKeys.has(ruleKey)) {
      remember(
        JSON.stringify([ruleKey, item.deviceId, branch]),
        index,
        new Date(item.occurredAt).getTime(),
      );
      if (item.status === "pending") keep.add(index);
      if (["sent", "covered", "attempting"].includes(item.status))
        remember(
          JSON.stringify([ruleKey, item.deviceId, "cooldown"]),
          index,
          new Date(item.sentAt ?? item.detectedAt).getTime(),
        );
    }
    if (["sent", "attempting", "covered", "failed"].includes(item.status))
      remember(
        JSON.stringify([
          item.userId,
          item.deviceId,
          item.kind === "connection" ? null : item.carId,
          branch,
        ]),
        index,
        new Date(item.occurredAt).getTime(),
      );
  });
  for (const value of latest.values()) keep.add(value.index);
  return history.filter(
    (_, index) => index >= history.length - limit || keep.has(index),
  );
}

export function advanceAlerts(
  rule: OwnedAlertRule,
  candidates: AlertEvent[],
  history: EngineHistory[],
  now: Date,
  timeZone: string,
  activeDevices: Set<string>,
  completedKeys?: ReadonlySet<string>,
): { history: EngineHistory[]; send: EngineHistory[]; changed: boolean } {
  const next = history.slice();
  const send: EngineHistory[] = [];
  let changed = false;
  const candidatesByKey = new Map(
    candidates.map((event) => [event.key, event]),
  );
  for (let index = 0; index < next.length; index++) {
    const item = next[index];
    if (
      item.userId !== rule.userId ||
      item.ruleId !== rule.id ||
      item.status !== "pending"
    )
      continue;
    const candidate = candidatesByKey.get(item.key);
    if (
      !rule.enabled ||
      !rule.enabledAt ||
      !rule.deviceIds.includes(item.deviceId) ||
      !activeDevices.has(item.deviceId) ||
      !candidate ||
      completedKeys?.has(item.key) ||
      new Date(candidate.occurredAt).getTime() <
        new Date(rule.enabledAt).getTime()
    ) {
      next[index] = { ...item, status: "recovered" };
      changed = true;
    }
  }
  if (!rule.enabled || !rule.enabledAt)
    return { history: changed ? next : history, send, changed };
  for (const event of candidates
    .slice()
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))) {
    if (
      new Date(event.occurredAt).getTime() < new Date(rule.enabledAt).getTime()
    )
      continue;
    for (const deviceId of rule.deviceIds) {
      if (!activeDevices.has(deviceId)) continue;
      const duplicate = next.find(
        (item) =>
          item.userId === rule.userId &&
          item.ruleId === rule.id &&
          item.deviceId === deviceId &&
          item.key === event.key,
      );
      if (duplicate && duplicate.status !== "pending") continue;
      const previous = next
        .filter(
          (item) =>
            item.userId === rule.userId &&
            item.ruleId === rule.id &&
            item.deviceId === deviceId &&
            ["sent", "covered", "attempting"].includes(item.status),
        )
        .reduce(
          (last, item) =>
            Math.max(last, new Date(item.sentAt ?? item.detectedAt).getTime()),
          -Infinity,
        );
      const alreadyHandled = next.some(
        (item) =>
          item.userId === rule.userId &&
          item.deviceId === deviceId &&
          item.kind === rule.kind &&
          (rule.kind === "connection" || item.carId === rule.carId) &&
          item.key === event.key &&
          ["sent", "attempting", "covered", "failed"].includes(item.status),
      );
      let status: AlertHistory["status"] = "attempting";
      if (alreadyHandled) status = "cooldown";
      else if (quietNow(rule, now, timeZone))
        status = completedKeys?.has(event.key) ? "recovered" : "pending";
      else if (
        send.some((item) => item.deviceId === deviceId) ||
        now.getTime() - previous < rule.cooldownMinutes * 60_000
      )
        status = "cooldown";
      const item: EngineHistory = {
        ...event,
        occurredAt: duplicate?.occurredAt ?? event.occurredAt,
        detectedAt: duplicate?.detectedAt ?? now.toISOString(),
        userId: rule.userId,
        carId: rule.carId,
        ruleId: rule.id,
        deviceId,
        status,
        ...(status === "attempting" ? { sentAt: now.toISOString() } : {}),
      };
      const index = duplicate ? next.indexOf(duplicate) : -1;
      if (index < 0) {
        next.push(item);
        changed = true;
      } else if (
        Object.keys(item).length !== Object.keys(duplicate!).length ||
        Object.entries(item).some(
          ([key, value]) => duplicate![key as keyof EngineHistory] !== value,
        )
      ) {
        next[index] = item;
        changed = true;
      }
      if (status === "attempting") send.push(item);
    }
  }
  return { history: changed ? next : history, send, changed };
}
