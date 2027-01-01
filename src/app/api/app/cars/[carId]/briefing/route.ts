import { appContext, appJson, appNotFound } from "@/lib/app/request";
import { loadBriefing } from "@/lib/briefing-data";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/app/cars/[carId]/briefing">,
) {
  const context = await appContext(params);
  if (!context) return appNotFound();
  const { car, now, f } = context;
  const search = new URL(request.url).searchParams;
  return appJson(
    await loadBriefing(car.id, now, f, {
      period: search.get("period") ?? undefined,
      day: search.get("day") ?? undefined,
      reserve: search.get("reserve") ?? undefined,
    }),
  );
}
