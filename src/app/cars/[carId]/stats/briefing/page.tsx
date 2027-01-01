import { ChevronLeft, ChevronRight, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { DownloadBrief } from "@/components/download-brief";
import { PageTransition } from "@/components/page-transition";
import { Panel } from "@/components/panel";
import { SegmentedLinks } from "@/components/segmented-links";
import type { BriefingCard } from "@/lib/app/contract";
import { loadBriefing } from "@/lib/briefing-data";
import { reserveChoice } from "@/lib/briefing-vehicle";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { getT, getWebFormatter } from "@/lib/web-locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Driving reports") };
}

function Figures({
  card,
  action,
  wide = false,
}: {
  card: BriefingCard;
  action?: ReactNode;
  wide?: boolean;
}) {
  return (
    <Panel title={card.title} action={action}>
      {card.metrics.length > 0 && (
        <dl
          className={
            wide
              ? "mb-6 grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-6"
              : "mb-6 grid grid-cols-2 gap-5"
          }
        >
          {card.metrics.map(({ label, value, detail }) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm text-muted-foreground">{label}</dt>
              <dd className="mt-1 text-lg font-medium tabular wrap-anywhere md:text-xl">
                {value}
              </dd>
              {detail && (
                <dd className="mt-1 text-xs text-muted-foreground">{detail}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
      <ul className="space-y-2 text-sm text-muted-foreground">
        {card.notes.map((line, i) =>
          card.warning && i === 0 ? (
            <li
              key={line}
              className="flex items-start gap-2 font-medium text-warning"
            >
              <TriangleAlert className="size-4 shrink-0" aria-hidden />
              {line}
            </li>
          ) : (
            <li key={line}>{line}</li>
          ),
        )}
      </ul>
    </Panel>
  );
}

export default async function Briefing({
  params,
  searchParams,
}: PageProps<"/cars/[carId]/stats/briefing">) {
  const [car, query, f] = await Promise.all([
    requireCar(params),
    searchParams,
    getWebFormatter(),
  ]);
  const field = (name: string) =>
    typeof query[name] === "string" ? query[name] : undefined;
  const reserve = reserveChoice(field("reserve"));
  const page = await loadBriefing(car.id, new Date(), f, {
    period: field("period"),
    day: field("day"),
    reserve: String(reserve),
  });
  const { controls, period, previous, next, report, forecast, parking } = page;
  const base = carPath(car, "/stats/briefing");
  const href = (unit: string, day?: string, keep = reserve) =>
    `${base}?period=${unit}&reserve=${keep}${day ? "&day=" + day : ""}`;
  const stepClass =
    "inline-flex size-11 items-center justify-center rounded bg-card hover:bg-accent";
  return (
    <PageTransition>
      <div className="pt-6 md:pt-10">
        <BackLink href={carPath(car, "/stats")} label={f.t("Stats")} />
        <header className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[32px] leading-tight font-medium md:text-[40px]">
            {page.title}
          </h1>
          <SegmentedLinks
            label={page.title}
            active={period}
            items={(["day", "week", "month"] as const).map((id) => ({
              id,
              label: controls[id],
              href: href(id),
            }))}
          />
        </header>
        <div className="my-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-base font-medium tabular">{page.dates}</p>
          <div className="flex items-center gap-2">
            {next && (
              <Link
                href={href(period)}
                className="p-2 text-sm text-muted-foreground hover:text-foreground"
              >
                {controls.latest}
              </Link>
            )}
            {previous && (
              <Link
                href={href(period, previous)}
                prefetch={false}
                className={stepClass}
                aria-label={controls.back}
              >
                <ChevronLeft className="size-5" />
              </Link>
            )}
            {next && (
              <Link
                href={href(period, next)}
                prefetch={false}
                className={stepClass}
                aria-label={controls.forward}
              >
                <ChevronRight className="size-5" />
              </Link>
            )}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4">
        <Figures
          card={report}
          wide
          action={
            report.metrics.length > 0 ? (
              <DownloadBrief card={report} dates={page.shareDates} />
            ) : null
          }
        />
        {page.days.length > 0 && (
          <Panel title={controls.breakdown}>
            <ul className="divide-y divide-border">
              {page.days.map((row) => (
                <li key={row.day}>
                  <Link
                    className="block rounded px-1 py-3 text-sm tabular hover:bg-accent"
                    href={href("day", row.day)}
                    prefetch={false}
                    aria-label={row.spokenLabel}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-1">
                      <span>{row.label}</span>
                      <span className="font-medium">{row.distance}</span>
                    </span>
                    <span className="mt-2 block h-1.5 rounded bg-muted">
                      <span
                        className="block h-full rounded bg-chart-1"
                        style={{ width: `${row.share * 100}%` }}
                      />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {forecast && parking && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3">
              <Figures card={forecast} />
              {forecast.metrics.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-sm text-muted-foreground">
                  {controls.reserve}
                  <SegmentedLinks
                    active={String(reserve)}
                    label={controls.reserve}
                    items={[0, 10, 20].map((value) => ({
                      id: String(value),
                      label: `${value}%`,
                      href: href("day", undefined, value),
                    }))}
                  />
                </div>
              )}
            </div>
            <Figures card={parking} />
          </div>
        )}
      </div>
    </PageTransition>
  );
}
