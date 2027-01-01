export const commuteWindows = [30, 60, 90, 365];
export const defaultCommuteWindow = 30;

export function isCommuteWindow(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 365
  );
}

export function parseCommuteWindow(value: unknown) {
  if (typeof value !== "string" || !/^[0-9]{1,3}$/.test(value)) return null;
  const days = Number(value);
  return isCommuteWindow(days) ? days : null;
}
