import { getT, getWebFormatter } from "@/lib/web-locale";
import { ChevronLeft, CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SeriesChart } from "@/components/charts/series-chart";
import { DownloadLink } from "@/components/download-link";
import { MapsOff, RouteMap } from "@/components/maps";
import { Stat } from "@/components/overview/stat";
import { PageTransition } from "@/components/page-transition";
import { Panel } from "@/components/panel";
import { assessConsumption, ratedWhPerKm } from "@/lib/assessment";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { mapThemeOf } from "@/lib/preferences";
import { findDrive } from "@/lib/queries";
import { levelsUsedText } from "@/lib/vehicle";
import { getPreferences } from "@/lib/viewer";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Drive") };
}

const colors = {
  speed: "var(--chart-1)",
  power: "var(--chart-4)",
  elevation: "var(--chart-3)",
  battery: "var(--chart-2)",
};

function parseDriveId(value: string): number | null {
  return /^\d{1,9}$/.test(value) ? Number(value) : null;
}

export default async function DrivePage({
  params,
}: PageProps<"/cars/[carId]/drives/[driveId]">) {
  const t = await getT();

  const [car, { driveId }, f, preferences] = await Promise.all([
    requireCar(params),
    params,
    getWebFormatter(),
    getPreferences(),
  ]);
  const id = parseDriveId(driveId);
  const found = id === null ? null : await findDrive(car, id);
  if (!found) notFound();
  const { drive, route, series, energy } = found;
  const now = new Date();
  const rows = series.map((point) => ({
    at: point.at,
    speed: f.speedValue(point.speedKmh),
    power: point.powerKw,
    elevation: f.elevationValue(point.elevationM),
    battery: point.battery,
  }));
  const hasSeries = rows.length > 1;

  return (
    <PageTransition>
      <div className="pt-6 md:pt-10">
        <div className="flex items-center justify-between gap-4">
          <Link
            href={carPath(car, "/drives")}
            transitionTypes={["tab-back"]}
            className="inline-flex items-center gap-1 rounded py-1 pr-2 text-sm text-muted-foreground transition-tesla hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
            {t("Drives")}
          </Link>
          <DownloadLink
            href={`/api/cars/${car.id}/drives/${drive.id}.gpx`}
            label="GPX"
          />
        </div>
        <h1 className="mt-4 text-[32px] leading-[1.2] font-medium md:text-[40px]">
          {drive.to}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground tabular">
          {t("from")} {drive.from} · {f.day(drive.startAt, now)}{" "}
          {f.clock(drive.startAt)} {t("to")} {f.clock(drive.endAt)}
          {drive.outsideTempAvg !== null &&
            t(" · {0} outside", f.temperature(drive.outsideTempAvg))}
        </p>
        {drive.leftOpen && (
          <p className="mt-3 flex items-start gap-2 text-sm text-muted-foreground">
            <CircleAlert
              aria-hidden
              className="mt-0.5 size-4 shrink-0 text-warning"
            />
            {t(
              "TeslaMate did not close this drive. This happens when TeslaMate restarts during a drive. The values come from the position records.",
            )}
          </p>
        )}
      </div>

      <div className="mt-8 h-[22rem] overflow-hidden rounded-xl bg-card md:h-[28rem]">
        {preferences.maps === "show" ? (
          <RouteMap route={route} theme={mapThemeOf(preferences)} />
        ) : (
          <MapsOff />
        )}
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Stat label={t("Distance")}>{f.distance(drive.distanceKm)}</Stat>
        <Stat label={t("Duration")}>{f.duration(drive.durationMin)}</Stat>
        <Stat
          label={t("Consumption")}
          assessment={assessConsumption(
            drive.efficiencyWhPerKm,
            ratedWhPerKm(car),
            f,
            drive.distanceKm,
          )}
        >
          {f.efficiency(drive.efficiencyWhPerKm)}
        </Stat>
        <Stat
          label={t("Battery")}
          detail={
            levelsUsedText(drive.startLevel, drive.endLevel, f.t) ?? undefined
          }
        >
          {drive.startLevel ?? "—"}% → {drive.endLevel ?? "—"}%
        </Stat>
        <Stat label={t("Top speed")}>{f.speed(drive.speedMaxKmh)}</Stat>
        <Stat
          label={t("Peak power")}
          detail={
            drive.powerMinKw !== null && drive.powerMinKw < 0
              ? t("Regen up to {0} kW", -drive.powerMinKw)
              : undefined
          }
        >
          {drive.powerMaxKw === null ? "—" : `${drive.powerMaxKw} kW`}
        </Stat>
        <Stat
          label={t("Energy recovered")}
          detail={
            hasSeries ? t("{0} used", f.energyFine(energy.usedKwh)) : undefined
          }
        >
          {hasSeries ? f.energyFine(energy.recoveredKwh) : "—"}
        </Stat>
        <Stat
          label={t("Climb")}
          detail={
            drive.descentM !== null
              ? t("{0} descent", f.elevation(drive.descentM))
              : undefined
          }
        >
          {f.elevation(drive.ascentM)}
        </Stat>
      </dl>

      {hasSeries && (
        <div className="mt-12 grid grid-cols-1 gap-4">
          <Panel title={t("Speed and power")}>
            <SeriesChart
              data={rows}
              xKey="at"
              xFormat="clock"
              chartStyle={f.chartStyle}
              series={[
                {
                  key: "speed",
                  label: t("Speed"),
                  color: colors.speed,
                  unit: f.units.speed,
                  kind: "area",
                },
                {
                  key: "power",
                  label: t("Power"),
                  color: colors.power,
                  unit: "kW",
                  axis: "right",
                },
              ]}
              yDomain={[0, "auto"]}
              rightDomain={["auto", "auto"]}
            />
          </Panel>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel title={t("Elevation ({0})", f.units.elevation)}>
              <SeriesChart
                data={rows}
                xKey="at"
                xFormat="clock"
                chartStyle={f.chartStyle}
                series={[
                  {
                    key: "elevation",
                    label: t("Elevation"),
                    color: colors.elevation,
                    unit: f.units.elevation,
                    kind: "area",
                  },
                ]}
                yDomain={["auto", "auto"]}
              />
            </Panel>
            <Panel title={t("Battery (%)")}>
              <SeriesChart
                data={rows}
                xKey="at"
                xFormat="clock"
                chartStyle={f.chartStyle}
                series={[
                  {
                    key: "battery",
                    label: t("Battery"),
                    color: colors.battery,
                    unit: "%",
                  },
                ]}
                yDomain={["auto", "auto"]}
                yFormat="percent"
              />
            </Panel>
          </div>
        </div>
      )}
    </PageTransition>
  );
}
