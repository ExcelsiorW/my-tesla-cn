export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { demoDatabaseAvailable, demoUnavailableMessage, isDemoMode } =
    await import("./lib/demo/mode");
  if (isDemoMode() && !demoDatabaseAvailable()) {
    console.error(demoUnavailableMessage);
  }
  const { startPushAlerts } = await import("./lib/push/alerts");
  startPushAlerts();
  const { startCustomAlerts } = await import("./lib/custom-alerts/runtime");
  startCustomAlerts();
  const { startHistory } = await import("./lib/history/recorder");
  startHistory();
  const { startAuthPruning } = await import("./lib/auth/session");
  startAuthPruning();
  const { announceSetup } = await import("./lib/auth/announce");
  announceSetup();
}
