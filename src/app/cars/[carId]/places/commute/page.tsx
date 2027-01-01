import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import {
  commuteWindows,
  defaultCommuteWindow,
  parseCommuteWindow,
} from "../../../../../../shared/commute-window";
import { redirect } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PageTransition } from "@/components/page-transition";
import { Panel, PanelNote } from "@/components/panel";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { loadCommute, saveCommute } from "@/lib/commute-data";
import { readPeriod } from "@/lib/insights";
import { getPreferences, getTimeZone } from "@/lib/viewer";
import { getT, getWebFormatter } from "@/lib/web-locale";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("Commute analysis") };
}

export default async function Commute({
  params,
  searchParams,
}: PageProps<"/cars/[carId]/places/commute">) {
  const [car, query, f, prefs] = await Promise.all([
    requireCar(params),
    searchParams,
    getWebFormatter(),
    getPreferences(),
  ]);
  const { t } = f;
  const period = readPeriod(
    typeof query.period === "string" ? query.period : undefined,
    prefs.period,
  );
  const windowDays = parseCommuteWindow(query.days) ?? defaultCommuteWindow;
  const page = await loadCommute(car.id, period, new Date(), f, windowDays);
  const { routes, settings, drives, comparison, sections } = page;
  const path = carPath(car, "/places/commute");
  const primaryCount = comparison?.primaryCount ?? sections.length;
  const more = sections.length - primaryCount;
  const requested = routes.find((r) => r.id === Number(query.drive))?.id;
  const selected = requested ?? settings?.driveId ?? routes[0]?.id;
  const days = settings?.days ?? [1, 2, 3, 4, 5];
  const slug = car.slug;
  async function submit(form: FormData) {
    "use server";
    const vehicle = await requireCar(Promise.resolve({ carId: slug }));
    const driveId = Number(form.get("drive"));
    const variants = Array.from(form.entries()).flatMap(([key, value]) =>
      key.startsWith("variant-") && value
        ? [{ id: Number(key.slice(8)), route: value }]
        : [],
    );
    const value =
      form.get("intent") === "remove"
        ? null
        : {
            driveId,
            days: form.getAll("days").map(Number),
            reserve: Number(form.get("reserve")),
            variants: driveId === Number(form.get("original")) ? variants : [],
          };
    const ok = await saveCommute(
      vehicle.id,
      value,
      new Date(),
      await getTimeZone(),
    );
    redirect(
      carPath(
        vehicle,
        `/places/commute?period=${period}&days=${windowDays}${ok ? "" : "&error=1"}`,
      ),
    );
  }
  const button =
    "inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground";
  const grid = (sections: typeof page.sections) => (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      {sections.map((section) => (
        <Panel
          key={section.title}
          title={section.title}
          className={section.kind === "roundTrips" ? "lg:col-span-2" : ""}
        >
          <p className="text-sm text-muted-foreground">{section.note}</p>
          <dl
            className={
              section.kind === "roundTrips"
                ? "mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
                : "mt-2 divide-y"
            }
          >
            {section.rows.map((row, i) => (
              <div className="py-3" key={i}>
                <dt className="text-sm">{row.title}</dt>
                <dd className="mt-1 font-medium tabular">{row.value}</dd>
                {row.detail && (
                  <dd className="mt-1 text-sm text-muted-foreground">
                    {row.detail}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </Panel>
      ))}
    </div>
  );
  return (
    <PageTransition>
      <div className="space-y-5 pt-6 md:pt-10">
        <BackLink
          href={carPath(car, `/places?period=${period}`)}
          label={t("Places")}
        />
        <header>
          <h1 className="text-3xl font-medium">{t("Commute analysis")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {page.sampleNote}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{page.updated}</p>
        </header>
        {comparison && (
          <div key={windowDays} className="space-y-2">
            <p className="text-balance text-sm font-medium" aria-live="polite">
              {t("Comparison period")} · {comparison.label}
            </p>
            <nav
              aria-label={t("Comparison period")}
              className="flex flex-wrap items-start gap-1 text-sm font-medium"
            >
              {commuteWindows.map((n) => (
                <Link
                  key={n}
                  prefetch={false}
                  scroll={false}
                  aria-current={windowDays === n ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center justify-center rounded-md px-2.5 sm:px-4 ${windowDays === n ? "bg-primary text-primary-foreground" : "bg-card hover:underline"}`}
                  href={`${path}?period=${period}&days=${n}${requested ? `&drive=${requested}` : ""}`}
                >
                  {t("{0} days", n)}
                </Link>
              ))}
              <details className="open:w-full">
                <summary
                  className={`w-fit cursor-pointer list-none rounded-md px-3 py-3 ${commuteWindows.includes(windowDays) ? "bg-card hover:underline" : "bg-primary text-primary-foreground"}`}
                >
                  {t("Custom")}
                </summary>
                <Form
                  action={path}
                  scroll={false}
                  prefetch={false}
                  className="mt-2 flex flex-wrap items-center gap-3"
                >
                  <input type="hidden" name="period" value={period} />
                  {requested && (
                    <input type="hidden" name="drive" value={requested} />
                  )}
                  <label className="flex flex-wrap items-center gap-2">
                    {t("Number of days (1–365)")}
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      pattern="0{0,2}[1-9]|0?[1-9][0-9]|[12][0-9]{2}|3[0-5][0-9]|36[0-5]"
                      title={t("Number of days (1–365)")}
                      required
                      name="days"
                      placeholder={String(windowDays)}
                      className="min-h-11 w-20 rounded-md border bg-background px-2 text-base tabular"
                    />
                  </label>
                  <button type="submit" className={button}>
                    {t("Apply")}
                  </button>
                </Form>
              </details>
            </nav>
          </div>
        )}
        <Panel
          title={
            settings
              ? t("Saved commute") +
                " · " +
                routes.find((r) => r.id === settings.driveId)?.title
              : t("Frequent routes")
          }
        >
          {routes.length ? (
            <form
              key={JSON.stringify([selected, settings])}
              action={submit}
              className="space-y-1"
            >
              <details
                open={!settings || !!query.drive || !!query.error}
                className="open:space-y-4"
              >
                <summary className="cursor-pointer text-sm font-medium py-2">
                  {settings ? t("Change commute") : t("Set as commute")}
                </summary>
                <input
                  type="hidden"
                  name="original"
                  value={settings?.driveId ?? ""}
                />
                <label className="block space-y-2 text-sm">
                  <span>
                    {t(
                      "Choose the outbound route. Its reverse is counted separately.",
                    )}
                  </span>
                  <select
                    className="block min-h-11 w-full rounded-md bg-background px-3"
                    name="drive"
                    defaultValue={selected}
                  >
                    {routes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
                  <fieldset>
                    <legend>{t("Commute days")}</legend>
                    <div className="flex flex-wrap gap-x-4">
                      {[1, 2, 3, 4, 5, 6, 0].map((day) => (
                        <label
                          key={day}
                          className="flex min-h-11 items-center gap-2"
                        >
                          <input
                            type="checkbox"
                            name="days"
                            value={day}
                            defaultChecked={days.includes(day)}
                          />
                          {page.weekdays[day]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend>{t("Battery reserve")}</legend>
                    <div className="flex gap-4">
                      {[0, 10, 20].map((value) => (
                        <label
                          key={value}
                          className="flex min-h-11 items-center gap-2"
                        >
                          <input
                            type="radio"
                            name="reserve"
                            value={value}
                            defaultChecked={value === (settings?.reserve ?? 10)}
                          />
                          {value}%
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
                {query.error && (
                  <p role="alert">
                    {t("Check the route and choose at least one day.")}
                  </p>
                )}
                <div className="flex flex-wrap gap-3">
                  <button className={button}>
                    {t(settings ? "Save commute" : "Set as commute")}
                  </button>
                  {settings && (
                    <button
                      className="min-h-11 rounded-md bg-background px-5 text-sm"
                      name="intent"
                      value="remove"
                    >
                      {t("Remove commute")}
                    </button>
                  )}
                </div>
              </details>
              {drives.length > 0 && selected === settings?.driveId && (
                <details className="text-sm">
                  <summary className="cursor-pointer py-3 font-medium">
                    {t("Confirm routes")} ·{" "}
                    {t("Last 100 drives within 60 days")}
                  </summary>
                  <p className="text-muted-foreground">
                    {t(
                      "Use A and B to mark different routes between the same places. Only confirmed drives are compared.",
                    )}
                  </p>
                  <ul className="my-3 max-h-96 divide-y overflow-auto">
                    {drives.map((d) => (
                      <li
                        key={d.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2"
                      >
                        <Link
                          className="underline underline-offset-4"
                          href={carPath(car, `/drives/${d.id}`)}
                        >
                          {d.title}
                        </Link>
                        <select
                          aria-label={d.label}
                          className="min-h-11 rounded-md bg-background px-3"
                          name={`variant-${d.id}`}
                          defaultValue={
                            settings?.variants.find((v) => v.id === d.id)
                              ?.route ?? ""
                          }
                        >
                          <option value="">{t("Unassigned")}</option>
                          <option>A</option>
                          <option>B</option>
                        </select>
                      </li>
                    ))}
                  </ul>
                  <button className={button}>{t("Save route labels")}</button>
                </details>
              )}
            </form>
          ) : (
            <PanelNote>
              {t("No route with 3 drives or more in this period.")}
            </PanelNote>
          )}
        </Panel>
        {sections.length > 0 && grid(sections.slice(0, primaryCount))}
        {more > 0 && (
          <details key={`more-${windowDays}`}>
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
              {t("More comparisons ({0})", more)}
            </summary>
            {grid(sections.slice(primaryCount))}
          </details>
        )}
      </div>
    </PageTransition>
  );
}
