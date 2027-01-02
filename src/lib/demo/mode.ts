export const demoUnavailableMessage =
  "Demo mode requires an image built with INCLUDE_DEMO_DB=1 (default). Rebuild without INCLUDE_DEMO_DB=0.";

export function isDemoMode(
  environment: Record<string, string | undefined> = process.env,
): boolean {
  const value = environment.DEMO_MODE?.trim().toLowerCase();
  return value === "1" || value === "true";
}

export function demoDatabaseAvailable(
  environment: Record<string, string | undefined> = process.env,
): boolean {
  return environment.DEMO_DB_INCLUDED?.trim() !== "0";
}
