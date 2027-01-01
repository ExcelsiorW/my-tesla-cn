type Delivery = { sessionId: string; at: number };
const key = Symbol.for("my-tesla.native-charge-deliveries");
type Global = typeof globalThis & { [key]?: Map<number, Delivery[]> };
function store(): Map<number, Delivery[]> {
  const global = globalThis as Global;
  return (global[key] ??= new Map<number, Delivery[]>());
}
export function recordNativeCharge(
  carId: number,
  sessionId: string,
  at: number,
) {
  const deliveries = (store().get(carId) ?? []).filter(
    (item) => at - item.at < 30 * 60_000,
  );
  deliveries.push({ sessionId, at });
  store().set(carId, deliveries);
}
export function nativeChargeCovered(
  carId: number,
  sessionId: string,
  occurredAt: string,
): boolean {
  const at = new Date(occurredAt).getTime();
  return (store().get(carId) ?? []).some(
    (item) =>
      item.sessionId === sessionId && Math.abs(item.at - at) < 2 * 60_000,
  );
}
