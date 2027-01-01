export const keychainKeys = {
  connection: "connection",
  car: "car",
  alerts: "alert-events",
  customAlerts: "custom-alerts",
  alertToken: "alert-token",
} as const;

export const installMark = "installed";

export function isNewInstall(storedKeys: readonly string[]): boolean {
  return storedKeys.length === 0;
}
