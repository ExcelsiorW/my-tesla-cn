const bucketMs = 60_000;
const epochKeyValue = "epoch";
const minutePrefix = "minute:";

export function cacheBucketKey(from: Date | null): string {
  if (from === null) return epochKeyValue;
  const bucket = Math.floor(from.getTime() / bucketMs) * bucketMs;
  return `${minutePrefix}${bucket}`;
}

export function cacheWindowSince(key: string): Date {
  if (key === epochKeyValue) return new Date(0);
  const bucket = Number(key.slice(minutePrefix.length));
  return Number.isFinite(bucket) ? new Date(bucket) : new Date(0);
}

export function edgesKey(edges: readonly number[]): string {
  return edges.join(",");
}

export function parseEdgesKey(key: string): number[] {
  return key === "" ? [] : key.split(",").map(Number);
}
