import { getT, getWebFormatter } from "@/lib/web-locale";
import type { Metadata } from "next";
import Link from "next/link";
import type { AxisFormat } from "@/components/charts/axis-format";
import { niceDomain } from "@/components/charts/nice-domain";
import { SeriesChart } from "@/components/charts/series-chart";
import { Metric } from "@/components/metric";
import { PageTransition } from "@/components/page-transition";
import { Panel, PanelNote } from "@/components/panel";
import { PeriodLinks } from "@/components/period-links";
import { SegmentedLinks } from "@/components/segmented-links";
import {
  batteryChargesSummary,
  batteryChargingContext,
  batteryHistoryBundle,
  batteryNow,
  chargeLevelTrend,
  idlePeriods,
  levelTime,
  projectedRanges,
  stateTimes,
} from "@/lib/battery-data";
import {
  assessAsleep,
  assessChargingEfficiency,
  assessIdleLoss,
  assessIdlePower,
  assessmentTitle,
  toneClass,
} from "@/lib/assessment";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import type { Formatter } from "@/lib/format";
import {
  batteryFigures,
  batteryHealthDetails,
  chargeAdvice,
  idleWatts,
  levelChargeHistogram,
} from "@/lib/battery-figures";
import { batteryEvidence } from "@/lib/battery-evidence";
import { batteryHistoricalEstimates } from "@/lib/battery-history";
import {
  batteryChartChoices,
  batteryChartRows,
  batteryEvidenceView,
  type BatteryAxis,
  type BatteryTemperature,
} from "@/lib/battery-evidence-view";
import {
  drainRate,
  levelShares,
  periodStart,
  periods,
  readPeriod,
  type IdlePeriod,
} from "@/lib/insights";
import {
  levelTrendRows,
  rangeByLevel,
  rangeByTemperature,
  stateShares,
} from "@/lib/trends";
import { cn } from "@/lib/utils";
import { getPreferences } from "@/lib/viewer";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Battery") };
}

const colors = {
  capacity: "var(--chart-1)",
  range: "var(--chart-1)",
  start: "var(--chart-3)",
  end: "var(--charge)",
  level: "var(--chart-1)",
  usable: "var(--chart-4)",
};

function HealthBar({
  now,
  reference,
  health,
  caption,
  f,
}: {
  now: number;
  reference: number;
  health: number;
  caption: string | null;
  f: Formatter;
}) {
  const t = f.t;

  return (
    <div>
      <div className="relative h-2 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary transition-[width] duration-700 ease-tesla starting:w-0!"
          style={{ width: `${health}%` }}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-subtle tabular">
        <span>0 kWh</span>
        <span>
          {f.number(now, 1)} {t("of")} {f.number(reference, 1)} kWh
        </span>
      </div>
      {caption && <p className="mt-1 text-xs text-subtle tabular">{caption}</p>}
    </div>
  );
}

function ShareRow({
  label,
  share,
  detail,
  tone = "bg-primary",
}: {
  label: string;
  share: number;
  detail?: string;
  tone?: string;
}) {
  return (
    <li>
      <div className="flex items-baseline justify-between gap-4 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular">
          {detail ? `${detail} · ` : ""}
          {Math.round(share * 100)}%
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full ${tone} transition-[width] duration-700 ease-tesla starting:w-0!`}
          style={{ width: `${share * 100}%` }}
        />
      </div>
    </li>
  );
}

function RangeCurve({
  title,
  data,
  xKey,
  xFormat,
  xLabel,
  f,
}: {
  title: string;
  data: { range: number }[];
  xKey: string;
  xFormat: AxisFormat;
  xLabel: string;
  f: Formatter;
}) {
  const t = f.t;

  return (
    <div>
      <h3 className="mb-2 text-xs text-subtle">{title}</h3>
      {data.length > 1 ? (
        <SeriesChart
          data={data}
          xKey={xKey}
          xFormat={xFormat}
          xLabel={xLabel}
          chartStyle={f.chartStyle}
          series={[
            {
              key: "range",
              label: t("Range"),
              color: colors.range,
              unit: f.units.distance,
            },
          ]}
          yDomain={niceDomain(data.map((row) => row.range))}
          height={150}
        />
      ) : (
        <PanelNote>{t("No record yet.")}</PanelNote>
      )}
    </div>
  );
}

function IdleRow({
  period,
  f,
  now,
}: {
  period: IdlePeriod;
  f: Formatter;
  now: Date;
}) {
  const t = f.t;

  const watts = idleWatts(period);
  const power = assessIdlePower(watts, f);
  return (
    <tr className="border-t border-border">
      <th scope="row" className="py-3 pr-4 text-left font-normal">
        <span className="block">
          {f.day(period.start, now)}{" "}
          <span className="text-muted-foreground">{f.clock(period.start)}</span>
        </span>
        <span className="block text-xs text-subtle sm:hidden">
          {f.duration(period.durationS / 60)} ·{" "}
          {Math.round(period.standby * 100)}
          {t("% asleep")}
        </span>
      </th>
      <td className="hidden py-3 pr-4 text-right text-muted-foreground sm:table-cell">
        {f.duration(period.durationS / 60)}
      </td>
      <td className="hidden py-3 pr-4 text-right text-muted-foreground sm:table-cell">
        {Math.round(period.standby * 100)}%
      </td>
      <td className="py-3 pr-4 text-right">
        {period.rangeLostKm === null
          ? "—"
          : `${f.number(f.distanceValue(period.rangeLostKm) ?? 0, 1)} ${f.units.distance}`}
      </td>
      <td
        className={cn(
          "py-3 text-right text-muted-foreground",
          power && toneClass[power.tone],
        )}
        title={power ? assessmentTitle(power) : undefined}
      >
        {watts === null ? "—" : `${f.number(watts)} W`}
      </td>
    </tr>
  );
}

export default async function BatteryPage({
  params,
  searchParams,
}: PageProps<"/cars/[carId]/battery">) {
  const t = await getT();

  const [car, query, f, preferences] = await Promise.all([
    requireCar(params),
    searchParams,
    getWebFormatter(),
    getPreferences(),
  ]);

  const now = new Date();
  const period = readPeriod(
    typeof query.period === "string" ? query.period : undefined,
    preferences.period,
  );
  const from = periodStart(period, now);
  const history = batteryHistoryBundle(car.id).then(async (bundle) => {
    const historical = batteryHistoricalEstimates(
      bundle.readings,
      bundle.usableKwhNew,
      now,
    );
    const first = historical[0]?.point;
    const last = historical.at(-1)?.point;
    const chargingContext =
      first && last
        ? await batteryChargingContext(car.id, first.at, last.at)
        : null;
    return {
      capacity: bundle.capacity,
      minimumKwh: bundle.minimumKwh,
      usableKwhNew: bundle.usableKwhNew,
      historical,
      chargingContext,
    };
  });
  const [
    { capacity, minimumKwh, usableKwhNew, historical, chargingContext },
    latest,
    summary,
    levels,
    idle,
    levelTrend,
    ranges,
    states,
  ] = await Promise.all([
    history,
    batteryNow(car.id),
    batteryChargesSummary(car.id, from),
    levelTime(car.id, from),
    idlePeriods(car.id, from),
    chargeLevelTrend(car.id, from),
    projectedRanges(car.id, from),
    stateTimes(car.id, from, now),
  ]);
  const { totals, levels: charges } = summary;

  const {
    estimate,
    health,
    bestRange,
    rangeNow,
    cycles,
    efficiency,
    totalCharged,
  } = batteryFigures(capacity, latest, totals, usableKwhNew);
  const details = batteryHealthDetails(
    estimate,
    minimumKwh,
    capacity.at(-1)?.odometerKm ?? null,
    f,
  );
  const shares = levelShares(
    levels.map((row) => ({ level: row.level, weightMs: row.seconds * 1000 })),
  );
  const trackedHours = levels.reduce((sum, row) => sum + row.seconds, 0) / 3600;
  const histogram = levelChargeHistogram(charges);
  const advice = chargeAdvice(car.lfpBattery, charges, now, t);
  const drain = drainRate(idle);
  const evidence = batteryEvidence(capacity, usableKwhNew, now, historical);
  const evidenceView = batteryEvidenceView(evidence, f, chargingContext);
  const chartChoices = batteryChartChoices(f);
  const axis: BatteryAxis = query.axis === "distance" ? "distance" : "date";
  const temperature: BatteryTemperature =
    query.temperature === "cold" ||
    query.temperature === "warm" ||
    query.temperature === "unknown"
      ? query.temperature
      : "all";
  const chartRows = batteryChartRows(evidence, f, axis, temperature);
  const chartHref = (
    nextAxis: BatteryAxis,
    nextTemperature: BatteryTemperature,
  ) => {
    const params = new URLSearchParams({
      period,
      axis: nextAxis,
      temperature: nextTemperature,
    });
    return `?${params.toString()}`;
  };
  const capacitySeries = capacity.map((point) => ({
    at: point.at.getTime(),
    range: Math.round(f.distanceValue(point.rangeKm) ?? 0),
  }));
  const periodLabel =
    periods.find((candidate) => candidate.id === period)?.label ?? "";
  const levelSeries = levelTrendRows(levelTrend);
  const rangeByOutside = rangeByTemperature(ranges.byTemperature, f);
  const rangeByBattery = rangeByLevel(ranges.byLevel, f);
  const stateTime = stateShares(states);

  return (
    <PageTransition>
      <div className="pt-6 md:pt-10">
        <p className="text-sm text-muted-foreground">{car.name}</p>
        <h1 className="mt-1 text-[32px] leading-[1.2] font-medium md:text-[40px]">
          {t("Battery")}
        </h1>
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Metric
          size="lg"
          label={t("Health")}
          value={health === null ? "—" : f.number(health, 1)}
          unit="%"
          assessment={details.assessment}
          detail={<span className="whitespace-normal">{details.detail}</span>}
        />
        <Metric
          size="lg"
          label={t("Capacity now")}
          value={estimate ? f.number(estimate.nowKwh, 1) : "—"}
          unit="kWh"
          detail={details.referenceDetail}
        />
        <Metric
          size="lg"
          label={t("Range at 100%")}
          value={
            rangeNow === null
              ? "—"
              : f.number(Math.round(f.distanceValue(rangeNow) ?? 0))
          }
          unit={f.units.distance}
          detail={bestRange ? t("Best {0}", f.distance(bestRange)) : undefined}
        />
        <Metric
          size="lg"
          label={t("Charge cycles")}
          value={cycles === null ? "—" : f.number(cycles, 1)}
          detail={t("{0} kWh added", f.number(totals.addedKwh))}
        />
      </dl>

      {estimate && health !== null && (
        <div className="mt-10">
          <HealthBar
            now={estimate.nowKwh}
            reference={estimate.referenceKwh}
            health={health}
            caption={details.caption}
            f={f}
          />
        </div>
      )}

      <details className="mt-8 rounded-xl bg-card p-5 md:p-6">
        <summary className="cursor-pointer text-sm font-medium">
          {t("Why is this the estimate?")}
        </summary>
        <div className="mt-4 space-y-2 text-sm text-muted-foreground">
          {evidenceView.notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
          <h2 className="pt-4 font-medium text-foreground">
            {t("Qualifying charges")}
          </h2>
          {evidenceView.sampleNote && <p>{evidenceView.sampleNote}</p>}
          <ol className="divide-y divide-border">
            {evidenceView.samples.map((sample, index) => (
              <li key={sample.id ?? index} className="py-3">
                {sample.id ? (
                  <Link
                    className="font-medium text-foreground underline"
                    href={carPath(car, `/charging/${sample.id}`)}
                  >
                    {sample.title}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">
                    {sample.title}
                  </span>
                )}
                <span className="ml-3 tabular">{sample.value}</span>
                <p>{sample.detail}</p>
                {sample.note && <p>{sample.note}</p>}
              </li>
            ))}
          </ol>
        </div>
      </details>

      <div className="mt-12 grid grid-cols-1 gap-4">
        <Panel title={t("Capacity (kWh)")}>
          <div className="mb-4 flex flex-wrap gap-3">
            <SegmentedLinks
              label={t("Horizontal axis")}
              active={axis}
              items={chartChoices.axes.map((choice) => ({
                ...choice,
                href: chartHref(choice.id, temperature),
              }))}
            />
            <SegmentedLinks
              label={t("Outside temperature")}
              active={temperature}
              items={chartChoices.temperatures.map((choice) => ({
                ...choice,
                href: chartHref(axis, choice.id),
              }))}
            />
          </div>
          <p className="mb-3 text-xs text-subtle">
            {t(
              "Temperature filters estimated points; each estimate still uses all qualifying charges available at that time.",
            )}
          </p>
          {chartRows.length > 1 ? (
            <SeriesChart
              data={chartRows}
              xKey="x"
              xFormat={axis === "date" ? "day" : "number"}
              xLabel={axis === "distance" ? f.units.distance : undefined}
              chartStyle={f.chartStyle}
              series={[
                {
                  key: "kwh",
                  label: t("Capacity"),
                  color: colors.capacity,
                  unit: "kWh",
                  digits: 1,
                  kind: "area",
                },
              ]}
              yDomain={niceDomain(chartRows.map((point) => point.kwh))}
              height={260}
            />
          ) : (
            <PanelNote>
              {t(
                "Not enough matching records or odometer readings for this chart.",
              )}
            </PanelNote>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel title={t("Range at 100% ({0})", f.units.distance)}>
            {capacitySeries.length > 1 ? (
              <SeriesChart
                data={capacitySeries}
                xKey="at"
                xFormat="day"
                chartStyle={f.chartStyle}
                series={[
                  {
                    key: "range",
                    label: t("Range"),
                    color: colors.range,
                    unit: f.units.distance,
                  },
                ]}
                yDomain={niceDomain(capacitySeries.map((point) => point.range))}
              />
            ) : (
              <PanelNote>{t("No record yet.")}</PanelNote>
            )}
          </Panel>
          <Panel title={t("Charging energy")}>
            {totals.sessions ? (
              <div className="flex h-full flex-col justify-between gap-8">
                <dl className="grid grid-cols-2 gap-x-6 gap-y-6">
                  <Metric
                    label={t("Added")}
                    value={f.number(totals.addedKwh)}
                    unit="kWh"
                    detail={`${totals.sessions} ${t(totals.sessions === 1 ? "session" : "sessions")}`}
                  />
                  <Metric
                    label={t("Efficiency")}
                    value={
                      efficiency === null ? "—" : Math.round(efficiency * 100)
                    }
                    unit="%"
                    assessment={assessChargingEfficiency(
                      efficiency === null ? null : efficiency * 100,
                      totals.dcKwh > totals.acKwh,
                      t,
                    )}
                    detail={t("Input {0} kWh", f.number(totals.usedKwh))}
                  />
                </dl>
                <ul className="space-y-4">
                  <ShareRow
                    label="AC"
                    share={totalCharged ? totals.acKwh / totalCharged : 0}
                    detail={`${f.number(totals.acKwh)} kWh`}
                    tone="bg-charge"
                  />
                  <ShareRow
                    label={t("DC fast")}
                    share={totalCharged ? totals.dcKwh / totalCharged : 0}
                    detail={`${f.number(totals.dcKwh)} kWh`}
                  />
                </ul>
              </div>
            ) : (
              <PanelNote>{t("No record yet.")}</PanelNote>
            )}
          </Panel>
        </div>
      </div>

      <div className="mt-14 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-medium">{t("Habits")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {period === "all"
              ? t("All records")
              : t("Last {0}", t(periodLabel))}
          </p>
        </div>
        <PeriodLinks base={carPath(car, "/battery")} active={period} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-4">
        <Panel title={t("Charge level (%)")}>
          {levelSeries.rows.length > 1 ? (
            <SeriesChart
              data={levelSeries.rows}
              xKey="at"
              xFormat="day"
              chartStyle={f.chartStyle}
              series={[
                {
                  key: "level",
                  label: t("Battery"),
                  color: colors.level,
                  unit: "%",
                  kind: "area",
                },
                ...(levelSeries.usableDiffers
                  ? [
                      {
                        key: "usable",
                        label: t("Usable"),
                        color: colors.usable,
                        unit: "%",
                      },
                    ]
                  : []),
              ]}
              yDomain={[0, 100]}
              yFormat="percent"
            />
          ) : (
            <PanelNote>{t("No record yet.")}</PanelNote>
          )}
        </Panel>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title={t("Time at each level")}
            action={
              trackedHours ? (
                <span className="text-xs text-subtle tabular">
                  {t("{0} h recorded", f.number(trackedHours))}
                </span>
              ) : undefined
            }
          >
            {trackedHours ? (
              <ul className="space-y-4">
                {[...shares].reverse().map((band) => (
                  <ShareRow
                    key={band.id}
                    label={t(band.label)}
                    share={band.share}
                  />
                ))}
              </ul>
            ) : (
              <PanelNote>{t("No record yet.")}</PanelNote>
            )}
          </Panel>
          <Panel
            title={t("Time in each state")}
            action={
              stateTime.hours ? (
                <span className="text-xs text-subtle tabular">
                  {t("{0} h recorded", f.number(stateTime.hours))}
                </span>
              ) : undefined
            }
          >
            {stateTime.hours ? (
              <>
                <ul className="space-y-4">
                  {stateTime.states.map((row) => (
                    <ShareRow
                      key={row.state}
                      label={t(row.label)}
                      share={row.share}
                      detail={f.span(row.seconds / 60)}
                    />
                  ))}
                </ul>
                <p className="mt-4 text-xs text-subtle">
                  {t("Online includes driving and charging.")}
                </p>
              </>
            ) : (
              <PanelNote>{t("No record yet.")}</PanelNote>
            )}
          </Panel>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            title={t("Charge start and end levels")}
            action={
              charges.length ? (
                <span className="text-xs text-subtle tabular">
                  {charges.length} {t("charges")}
                </span>
              ) : undefined
            }
          >
            {charges.length ? (
              <SeriesChart
                data={histogram}
                xKey="level"
                xFormat="percent"
                chartStyle={f.chartStyle}
                series={[
                  {
                    key: "start",
                    label: t("Start"),
                    color: colors.start,
                    kind: "bar",
                  },
                  {
                    key: "end",
                    label: t("End"),
                    color: colors.end,
                    kind: "bar",
                  },
                ]}
                yDomain={[0, "auto"]}
                wholeY
              />
            ) : (
              <PanelNote>{t("No record yet.")}</PanelNote>
            )}
            <div className="mt-4 space-y-1 text-xs text-subtle">
              <p>{advice.advice}</p>
              {advice.detail && <p>{advice.detail}</p>}
              <p>
                {t(
                  "TeslaMate sets the battery type in its car settings, under LFP battery.",
                )}
              </p>
            </div>
          </Panel>
          <Panel
            title={t("Projected range ({0})", f.units.distance)}
            action={<span className="text-xs text-subtle">{t("At 100%")}</span>}
          >
            <div className="space-y-6">
              <RangeCurve
                title={t("By outside temperature ({0})", f.units.temperature)}
                data={rangeByOutside}
                xKey="temperature"
                xFormat="number"
                xLabel="Outside"
                f={f}
              />
              <RangeCurve
                title={t("By battery level (%)")}
                data={rangeByBattery}
                xKey="level"
                xFormat="percent"
                xLabel="Battery"
                f={f}
              />
            </div>
          </Panel>
        </div>

        <Panel
          title={t("Idle drain")}
          action={
            <span className="text-xs text-subtle">
              {t("Parked for 6 hours or more")}
            </span>
          }
        >
          {drain ? (
            <>
              <dl className="grid grid-cols-2 gap-x-6 gap-y-6 md:grid-cols-4">
                <Metric
                  label={t("Range lost")}
                  value={f.number(f.distanceValue(drain.kmPerDay) ?? 0, 1)}
                  unit={`${f.units.distance}/${t("day")}`}
                />
                <Metric
                  label={t("Battery lost")}
                  value={f.number(drain.levelPerDay, 1)}
                  unit={`%/${t("day")}`}
                  assessment={assessIdleLoss(drain.levelPerDay, f)}
                />
                <Metric
                  label={t("Average power")}
                  value={drain.watts === null ? "—" : Math.round(drain.watts)}
                  unit="W"
                  assessment={assessIdlePower(drain.watts, f)}
                />
                <Metric
                  label={t("Asleep")}
                  value={Math.round(drain.standby * 100)}
                  unit="%"
                  assessment={assessAsleep(drain.standby, t)}
                  detail={t("of {0} h parked", f.number(drain.hours))}
                />
              </dl>
              <table className="mt-8 w-full text-sm tabular">
                <thead>
                  <tr className="text-left text-xs text-subtle">
                    <th scope="col" className="pr-4 pb-2 font-normal">
                      {t("Parked")}
                    </th>
                    <th
                      scope="col"
                      className="hidden pr-4 pb-2 text-right font-normal sm:table-cell"
                    >
                      {t("Duration")}
                    </th>
                    <th
                      scope="col"
                      className="hidden pr-4 pb-2 text-right font-normal sm:table-cell"
                    >
                      {t("Asleep")}
                    </th>
                    <th
                      scope="col"
                      className="pr-4 pb-2 text-right font-normal"
                    >
                      {t("Range lost")}
                    </th>
                    <th scope="col" className="pb-2 text-right font-normal">
                      {t("Power")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {idle.slice(0, 8).map((row) => (
                    <IdleRow
                      key={row.start.getTime()}
                      period={row}
                      f={f}
                      now={now}
                    />
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <PanelNote>{t("No record yet.")}</PanelNote>
          )}
        </Panel>
      </div>
    </PageTransition>
  );
}
