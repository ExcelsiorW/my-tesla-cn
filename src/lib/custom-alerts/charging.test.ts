import { expect, test } from "bun:test";
import { chargeStep } from "./charging";

const live = {
  charging_state: "Charging",
  plugged_in: "true",
  charge_limit_soc: "80",
  battery_level: "60",
};

test("requires a valid connected stop, five minutes of continuity, and cancels on recovery", () => {
  const broker = new AbortController();
  const start = chargeStep(undefined, broker.signal, live, 0).watch;
  for (const state of ["", "unknown", "nil", " ", "Disconnected", "Complete"]) {
    expect(
      chargeStep(
        start,
        broker.signal,
        { ...live, charging_state: state },
        1_000,
      ).watch?.pendingAt,
    ).toBeNull();
  }
  const stopped = chargeStep(
    start,
    broker.signal,
    { ...live, charging_state: "Stopped" },
    1_000,
  ).watch;
  expect(
    chargeStep(
      stopped,
      broker.signal,
      { ...live, charging_state: "Stopped" },
      300_999,
    ).event,
  ).toBeNull();
  expect(
    chargeStep(
      stopped,
      broker.signal,
      { ...live, charging_state: "Stopped" },
      301_000,
    ).event?.kind,
  ).toBe("charging");
  expect(chargeStep(stopped, broker.signal, live, 301_000).event).toBeNull();
  expect(
    chargeStep(
      stopped,
      broker.signal,
      { ...live, charging_state: "Stopped", plugged_in: "false" },
      301_000,
    ).event,
  ).toBeNull();
  expect(
    chargeStep(
      stopped,
      broker.signal,
      { ...live, charging_state: "Stopped", battery_level: "bad" },
      301_000,
    ).event,
  ).toBeNull();
  broker.abort();
  expect(
    chargeStep(
      stopped,
      broker.signal,
      { ...live, charging_state: "Stopped" },
      301_000,
    ).watch,
  ).toBeUndefined();
});

test("missing readings restart the five-minute check without changing the stop identity", () => {
  const broker = new AbortController();
  const charging = chargeStep(undefined, broker.signal, live, 0).watch;
  const stopped = chargeStep(
    charging,
    broker.signal,
    { ...live, charging_state: "Stopped", battery_level: "" },
    1_000,
  ).watch;
  const ready = chargeStep(
    stopped,
    broker.signal,
    { ...live, charging_state: "Stopped" },
    61_000,
  ).watch;
  expect(
    chargeStep(
      ready,
      broker.signal,
      { ...live, charging_state: "Stopped" },
      360_999,
    ).event,
  ).toBeNull();
  const first = chargeStep(
    ready,
    broker.signal,
    { ...live, charging_state: "Stopped" },
    361_000,
  ).event;
  expect(first?.key).toBe("charging:1000");
  const invalid = chargeStep(
    ready,
    broker.signal,
    { ...live, charging_state: "Stopped", battery_level: "" },
    362_000,
  ).watch;
  const recovered = chargeStep(
    invalid,
    broker.signal,
    { ...live, charging_state: "Stopped" },
    363_000,
  ).watch;
  expect(
    chargeStep(
      recovered,
      broker.signal,
      { ...live, charging_state: "Stopped" },
      663_000,
    ).event?.key,
  ).toBe(first?.key);
});
