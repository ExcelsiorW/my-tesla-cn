import { getT, getWebFormatter } from "@/lib/web-locale";
import type { Metadata } from "next";
import Link from "next/link";
import { ChartColumn } from "lucide-react";
import { ChargerBadge } from "@/components/charger-badge";
import { DayHeading, rowLinkClass } from "@/components/day-list";
import { DotList } from "@/components/dot-list";
import { DownloadLink } from "@/components/download-link";
import { EmptyState } from "@/components/empty-state";
import { PageTransition } from "@/components/page-transition";
import { SectionHeader } from "@/components/section-header";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { chargesDayTotal } from "@/lib/day-total";
import { recentCharges } from "@/lib/queries";
import { cn } from "@/lib/utils";
import { ongoingText } from "@/lib/vehicle";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Charging") };
}

function LevelBar({
  start,
  end,
}: {
  start: number | null;
  end: number | null;
}) {
  if (start === null || end === null) return null;
  return (
    <div
      aria-hidden
      className="relative mt-2 h-1 w-full max-w-48 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="absolute inset-y-0 rounded-full bg-charge"
        style={{ left: `${start}%`, width: `${Math.max(0, end - start)}%` }}
      />
      <div
        className="absolute inset-y-0 left-0 rounded-full bg-subtle/50"
        style={{ width: `${start}%` }}
      />
    </div>
  );
}

export default async function ChargingPage({
  params,
}: PageProps<"/cars/[carId]/charging">) {
  const t = await getT();

  const [car, f] = await Promise.all([requireCar(params), getWebFormatter()]);
  const charges = await recentCharges(car.id);
  const now = new Date();
  const totalKwh = charges.reduce(
    (sum, charge) => sum + (charge.energyAddedKwh ?? 0),
    0,
  );
  const costs = charges
    .map((charge) => charge.cost)
    .filter((cost): cost is number => cost !== null);
  const totalCost = costs.reduce((sum, cost) => sum + cost, 0);

  return (
    <PageTransition>
      <SectionHeader
        title={t("Charging")}
        summary={
          charges.length
            ? [
                t(
                  "{0} recent {1}",
                  charges.length,
                  t(charges.length === 1 ? "charge" : "charges"),
                ),
                t("{0} added", f.energy(totalKwh)),
                costs.length ? t("{0} spent", f.cost(totalCost)) : null,
              ]
            : undefined
        }
        action={
          charges.length > 0 && (
            <div className="flex gap-2">
              <Link
                href={carPath(car, "/charging/insights")}
                transitionTypes={["tab-forward"]}
                className="inline-flex h-9 items-center gap-2 rounded bg-card px-3 text-sm font-medium transition-tesla hover:bg-accent"
              >
                <ChartColumn aria-hidden className="size-4" />
                {t("Insights")}
              </Link>
              <DownloadLink
                href={`/api/cars/${car.id}/charges.csv`}
                label="CSV"
              />
            </div>
          )
        }
      />
      {charges.length === 0 ? (
        <EmptyState title={t("No charges yet")}>
          {t(
            "A charge shows here after the car charges. TeslaMate records only from the moment you sign in.",
          )}
        </EmptyState>
      ) : (
        <div className="space-y-8">
          {f
            .groupByDay(charges, (charge) => charge.startAt, now)
            .map((group) => (
              <section key={group.label}>
                <DayHeading
                  title={group.label}
                  total={chargesDayTotal(group.items, f)}
                />
                <ul className="space-y-1">
                  {group.items.map((charge) => (
                    <li key={charge.id}>
                      <Link
                        href={carPath(car, `/charging/${charge.id}`)}
                        transitionTypes={["tab-forward"]}
                        className={cn(
                          "grid grid-cols-[4.5rem_1fr_auto] sm:grid-cols-[5rem_1fr_auto]",
                          rowLinkClass,
                        )}
                      >
                        <div className="tabular">
                          <p className="font-medium">
                            {f.clock(charge.startAt)}
                          </p>
                          <p className="text-xs text-subtle">
                            {charge.endAt
                              ? f.duration(charge.durationMin)
                              : t("Now")}
                          </p>
                        </div>
                        <div className="min-w-0">
                          <p className="flex items-center gap-2 font-medium">
                            <span className="truncate">{charge.place}</span>
                            <ChargerBadge fast={charge.fastCharger} />
                          </p>
                          <p className="text-sm text-muted-foreground tabular">
                            <DotList
                              parts={[
                                charge.startLevel !== null &&
                                charge.endLevel !== null
                                  ? `${charge.startLevel}% → ${charge.endLevel}%`
                                  : charge.endAt
                                    ? "—"
                                    : null,
                                charge.maxPowerKw
                                  ? t(
                                      "up to {0} kW",
                                      Math.round(charge.maxPowerKw),
                                    )
                                  : null,
                              ]}
                            />
                          </p>
                          <LevelBar
                            start={charge.startLevel}
                            end={charge.endLevel}
                          />
                        </div>
                        <div className="text-right tabular">
                          {charge.energyAddedKwh === null && !charge.endAt ? (
                            <p className="flex items-center justify-end gap-1.5 font-medium text-charge">
                              <span className="size-1.5 rounded-full bg-charge motion-safe:animate-pulse" />
                              {t(ongoingText)}
                            </p>
                          ) : (
                            <p className="font-medium">
                              +{f.energy(charge.energyAddedKwh)}
                            </p>
                          )}
                          <p className="text-xs text-subtle">
                            {charge.cost === null ? "" : f.cost(charge.cost)}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
        </div>
      )}
    </PageTransition>
  );
}
