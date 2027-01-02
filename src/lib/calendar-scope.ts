export const calendarScopes = [
  { id: "all", label: "Drives and charges" },
  { id: "drives", label: "Drives only" },
  { id: "charges", label: "Charges only" },
] as const;

export type CalendarScope = (typeof calendarScopes)[number]["id"];

export function calendarScope(value: unknown): CalendarScope {
  const found = calendarScopes.find((scope) => scope.id === value);
  return found ? found.id : "all";
}
