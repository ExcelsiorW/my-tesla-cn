import { appContext, appJson, appNotFound, parseId } from "@/lib/app/request";
import { otaWindow } from "@/lib/ota-comparison";
import { otaReport } from "@/lib/ota-data";
import { otaView } from "@/lib/ota-view";

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/app/cars/[carId]/updates/[updateId]">,
) {
  const context = await appContext(params);
  if (!context) return appNotFound();
  const id = parseId((await params).updateId);
  if (id === null) return appNotFound();
  const days = otaWindow(new URL(request.url).searchParams.get("days"));
  const report = await otaReport(context.car.id, id, days, context.now);
  return report
    ? appJson(otaView(report, context.f, context.now))
    : appNotFound();
}
