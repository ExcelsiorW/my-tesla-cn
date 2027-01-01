import { targetHref } from "@/navigation/targets";

const alertRoutes = { "/": "/", "/charging": "/charging" } as const;

export function alertRoute(url: unknown, day: unknown, driveId: unknown) {
  if (
    url === "/drives/timeline" &&
    typeof day === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(day)
  )
    return targetHref({ kind: "day", day }, "drives");
  if (
    url === "/drives/record" &&
    typeof driveId === "number" &&
    Number.isSafeInteger(driveId) &&
    driveId > 0
  )
    return targetHref({ kind: "drive", id: driveId }, "drives");
  return typeof url === "string" && Object.hasOwn(alertRoutes, url)
    ? alertRoutes[url as keyof typeof alertRoutes]
    : null;
}
