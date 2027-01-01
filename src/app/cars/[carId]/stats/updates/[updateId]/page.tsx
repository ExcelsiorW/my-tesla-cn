import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel } from "@/components/panel";
import { SegmentedLinks } from "@/components/segmented-links";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { otaWindow } from "@/lib/ota-comparison";
import { otaReport } from "@/lib/ota-data";
import { otaView } from "@/lib/ota-view";
import { getWebFormatter } from "@/lib/web-locale";
import type { AppTarget } from "@/lib/app/contract";

export const instant = false;

export default async function UpdatePage({
  params,
  searchParams,
}: PageProps<"/cars/[carId]/stats/updates/[updateId]">) {
  const [car, route, query, f] = await Promise.all([
    requireCar(params),
    params,
    searchParams,
    getWebFormatter(),
  ]);
  if (!/^\d{1,9}$/.test(route.updateId)) notFound();
  const days = otaWindow(typeof query.days === "string" ? query.days : null);
  const now = new Date();
  const report = await otaReport(car.id, Number(route.updateId), days, now);
  if (!report) notFound();
  const page = otaView(report, f, now);
  const path = carPath(car, `/stats/updates/${route.updateId}`);
  const targetPath = (target: AppTarget) =>
    target.kind === "drive"
      ? carPath(car, `/drives/${target.id}`)
      : target.kind === "charge"
        ? carPath(car, `/charging/${target.id}`)
        : null;
  return (
    <div className="space-y-6 py-8">
      <Link className="text-sm underline" href={carPath(car, "/stats")}>
        {f.t("Stats")}
      </Link>
      <div>
        <h1 className="text-3xl font-medium">{page.title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {page.subtitle} · {page.updated}
        </p>
      </div>
      <SegmentedLinks
        label={f.t("Comparison window")}
        active={String(days)}
        items={[7, 14, 30].map((n) => ({
          id: String(n),
          label: f.t("{0} days", n),
          href: `${path}?days=${n}`,
        }))}
      />
      <p className="text-sm text-muted-foreground">{page.note}</p>
      <div className="grid gap-4 lg:grid-cols-2">
        {page.panels.map((panel) => (
          <Panel key={panel.title} title={panel.title}>
            <div className="space-y-3 text-sm">
              {panel.blocks.map((block, index) =>
                block.kind === "note" ? (
                  <p
                    key={index}
                    className={
                      block.role === "caption"
                        ? "text-muted-foreground"
                        : "font-medium"
                    }
                  >
                    {block.text}
                  </p>
                ) : block.kind === "records" ? (
                  <details key={index}>
                    <summary className="cursor-pointer underline">
                      {f.t("Sample pairs")}
                    </summary>
                    <ol className="mt-3 divide-y divide-border">
                      {block.rows.map((row) => (
                        <li className="py-3" key={row.key}>
                          {row.target && targetPath(row.target) ? (
                            <Link
                              className="underline"
                              href={targetPath(row.target)!}
                            >
                              {row.title}
                            </Link>
                          ) : (
                            <span>{row.title}</span>
                          )}
                          {row.detail && (
                            <p className="text-muted-foreground">
                              {row.detail}
                            </p>
                          )}
                          {row.links.map((link) =>
                            targetPath(link.target) ? (
                              <Link
                                key={link.label}
                                className="underline"
                                href={targetPath(link.target)!}
                              >
                                {link.label}
                              </Link>
                            ) : null,
                          )}
                        </li>
                      ))}
                    </ol>
                  </details>
                ) : null,
              )}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}
