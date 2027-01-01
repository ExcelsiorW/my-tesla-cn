import type { LiveValues } from "../live/topics";
import type { AlertEvent } from "./model";

export type ChargeWatch = {
  connection: AbortSignal;
  state: string | null;
  stoppedAt: number | null;
  pendingAt: number | null;
};

export function chargeStep(
  previous: ChargeWatch | undefined,
  connection: AbortSignal | null,
  values: LiveValues,
  now: number,
): { watch: ChargeWatch | undefined; event: AlertEvent | null } {
  if (!connection || connection.aborted)
    return { watch: undefined, event: null };
  const state = values.charging_state ?? null;
  const current = previous?.connection === connection ? previous : undefined;
  const parse = (value: string | undefined) =>
    value === undefined || value.trim() === "" ? NaN : Number(value);
  const level = parse(values.battery_level),
    target = parse(values.charge_limit_soc);
  const stoppedAt =
    state === "Stopped" || state === "NoPower"
      ? current?.state === "Charging"
        ? now
        : (current?.stoppedAt ?? null)
      : null;
  const valid =
    stoppedAt !== null &&
    values.plugged_in === "true" &&
    Number.isFinite(level) &&
    level >= 0 &&
    level <= 100 &&
    Number.isFinite(target) &&
    target >= 0 &&
    target <= 100 &&
    target - level >= 10;
  const pendingAt = valid ? (current?.pendingAt ?? now) : null;
  const watch = { connection, state, stoppedAt, pendingAt };
  if (stoppedAt === null || pendingAt === null || now - pendingAt < 5 * 60_000)
    return { watch, event: null };
  return {
    watch,
    event: {
      key: `charging:${stoppedAt}`,
      kind: "charging",
      occurredAt: new Date(stoppedAt).toISOString(),
      detectedAt: new Date(now).toISOString(),
      detail: `${level}% · ${target}%`,
      day: null,
      driveId: null,
    },
  };
}
