import { getT, getWebFormatter } from "@/lib/web-locale";
import { BatteryCharging, CirclePause, Route } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { MapsOff, TripMap } from "@/components/maps";
import { Stat } from "@/components/overview/stat";
import { PageTransition } from "@/components/page-transition";
import { TripRow } from "@/components/trip-row";
import { assessConsumption, ratedWhPerKm } from "@/lib/assessment";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import type { Formatter } from "@/lib/format";
import { tripMarkers } from "@/lib/map-points";
import { mapThemeOf } from "@/lib/preferences";
import { tripRoutes } from "@/lib/queries";
import {
  stopDetail,
  stopsText,
  tripDestination,
  tripOrigin,
  tripSteps,
  tripSummary,
  type TripStep,
} from "@/lib/trip";
import { findTrip } from "@/lib/trip-data";
import { getPreferences } from "@/lib/viewer";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Trip") };
}

function parseTripId(value: string): number | null {
  return /^\d{1,9}$/.test(value) ? Number(value) : null;
}

function StepRow({
  step,
  base,
  f,
}: {
  step: TripStep;
  base: string;
  f: Formatter;
}) {
  if (step.kind === "leg") {
    const { leg } = step;
    return (
      <TripRow
        href={`${base}/drives/${leg.driveId}`}
        clock={f.clock(step.at)}
        icon={Route}
        tone="drive"
        title={`${leg.from} → ${leg.to}`}
        detail={`${f.distance(leg.distanceKm)} · ${f.duration(leg.durationMin)} · ${f.efficiency(leg.consumptionWhPerKm)}`}
      />
    );
  }
  const { stop } = step;
  const [charge] = stop.charges;
  return (
    <TripRow
      href={charge ? `${base}/charging/${charge.id}` : undefined}
      clock={f.clock(step.at)}
      icon={stop.charged ? BatteryCharging : CirclePause}
      tone={stop.charged ? "charge" : "stop"}
      title={stop.place}
      detail={stopDetail(stop, f)}
    />
  );
}

export default async function TripPage({
  params,
}: PageProps<"/cars/[carId]/drives/trip/[tripId]">) {
  const t = await getT();

  const [car, { tripId }, f, preferences] = await Promise.all([
    requireCar(params),
    params,
    getWebFormatter(),
    getPreferences(),
  ]);
  const id = parseTripId(tripId);
  const trip = id === null ? null : await findTrip(car, id);
  if (!trip) notFound();
  const routes =
    preferences.maps === "show"
      ? await tripRoutes(
          car.id,
          trip.drives.map((drive) => drive.id),
        )
      : null;
  const now = new Date();
  const base = carPath(car);
  const summary = tripSummary(trip);
  const destination = tripDestination(trip);

  return (
    <PageTransition>
      <div className="pt-6 md:pt-10">
        <BackLink href={`${base}/drives`} label={t("Drives")} />
        <h1 className="mt-4 text-[32px] leading-[1.2] font-medium md:text-[40px]">
          {destination.place}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground tabular">
          {tripOrigin(trip, f.t)} · {f.day(trip.startAt, now)}{" "}
          {f.clock(trip.startAt)} {t("to")} {f.clock(trip.endAt)}
        </p>
      </div>

      <div className="mt-8 h-[22rem] overflow-hidden rounded-xl bg-card md:h-[28rem]">
        {routes ? (
          <TripMap
            routes={trip.drives.flatMap((drive) => {
              const route = routes.get(drive.id);
              return route ? [route] : [];
            })}
            markers={tripMarkers(trip, routes, f)}
            theme={mapThemeOf(preferences)}
          />
        ) : (
          <MapsOff />
        )}
      </div>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Stat
          label={t("Distance")}
          detail={`${summary.legs} ${t(summary.legs === 1 ? "drive" : "drives")}`}
        >
          {f.distance(summary.distanceKm)}
        </Stat>
        <Stat
          label={t("Duration")}
          detail={t("{0} driving", f.duration(summary.drivingMin))}
        >
          {f.duration(summary.totalMin)}
        </Stat>
        <Stat
          label={t("Stopped")}
          detail={stopsText(summary, f.t) ?? undefined}
        >
          {f.duration(summary.stoppedMin)}
        </Stat>
        <Stat
          label={t("Consumption")}
          assessment={assessConsumption(
            summary.consumptionWhPerKm,
            ratedWhPerKm(car),
            f,
            summary.distanceKm,
          )}
        >
          {f.efficiency(summary.consumptionWhPerKm)}
        </Stat>
        <Stat label={t("Battery")}>
          {summary.startLevel ?? "—"}% → {summary.endLevel ?? "—"}%
        </Stat>
        <Stat
          label={t("Energy used")}
          detail={
            summary.charges > 0
              ? t("+{0} added", f.energy(summary.energyAddedKwh))
              : undefined
          }
        >
          {f.energy(summary.energyUsedKwh)}
        </Stat>
        {summary.cost !== null && (
          <Stat label={t("Charging cost")}>{f.cost(summary.cost)}</Stat>
        )}
        <Stat
          label={t("Average speed")}
          detail={
            summary.speedMaxKmh === null
              ? undefined
              : t("Top {0}", f.speed(summary.speedMaxKmh))
          }
        >
          {f.speed(summary.movingSpeedKmh)}
        </Stat>
      </dl>

      <ul className="mt-10 space-y-1">
        {tripSteps(trip).map((step) => (
          <li key={`${step.kind}-${step.at.getTime()}`}>
            <StepRow step={step} base={base} f={f} />
          </li>
        ))}
      </ul>
    </PageTransition>
  );
}
