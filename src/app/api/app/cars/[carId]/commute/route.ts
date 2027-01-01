import {
  defaultCommuteWindow,
  parseCommuteWindow,
} from "../../../../../../../shared/commute-window";
import {
  appContext,
  appJson,
  appNotFound,
  readJsonBody,
} from "@/lib/app/request";
import { loadCommute, saveCommute } from "@/lib/commute-data";
import { readPeriod } from "@/lib/insights";

type Context = RouteContext<"/api/app/cars/[carId]/commute">;

export async function GET(request: Request, { params }: Context) {
  const context = await appContext(params);
  if (!context) return appNotFound();
  const { car, now, preferences, f } = context;
  const query = new URL(request.url).searchParams;
  const period = readPeriod(
    query.get("period") ?? undefined,
    preferences.period,
  );
  const days = parseCommuteWindow(query.get("days")) ?? defaultCommuteWindow;
  return appJson(await loadCommute(car.id, period, now, f, days));
}

export async function PUT(request: Request, { params }: Context) {
  const context = await appContext(params);
  if (!context) return appNotFound();
  const { car, now, f } = context;
  if (
    !(await saveCommute(car.id, await readJsonBody(request), now, f.timeZone))
  )
    return appJson(
      { error: f.t("Check the route and choose at least one day.") },
      400,
    );
  return appJson({ ok: true });
}
