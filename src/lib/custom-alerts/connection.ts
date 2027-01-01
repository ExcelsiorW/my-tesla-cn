export function outageStart(
  saved: number | null,
  observed: number | null,
  previousObserved?: number | null,
): number | null {
  if (observed === null) return null;
  if (previousObserved !== undefined && previousObserved !== observed)
    return observed;
  return saved === null ? observed : Math.min(saved, observed);
}
