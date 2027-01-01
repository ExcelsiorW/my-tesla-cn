import { Metric } from "@/components/metric";
import { assessConsumption, ratedWhPerKm } from "@/lib/assessment";
import type { Formatter } from "@/lib/format";
import type { Car } from "@/lib/queries";
import type { ChargeTotals, DriveTotals } from "@/lib/stats-data";
import { statsTotals } from "@/lib/stats-figures";

export function StatsTotals({
  car,
  drives,
  charges,
  f,
}: {
  car: Car;
  drives: DriveTotals;
  charges: ChargeTotals;
  f: Formatter;
}) {
  const t = f.t;

  const { whPerKm, distanceTotal, costPer100 } = statsTotals(
    drives,
    charges.cost,
    f,
  );
  return (
    <>
      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Metric
          size="lg"
          label={t("Distance")}
          value={f.number(distanceTotal)}
          unit={f.units.distance}
          detail={`${drives.drives} ${t(drives.drives === 1 ? "drive" : "drives")}`}
        />
        <Metric
          size="lg"
          fitDuration
          label={t("Driving time")}
          value={f.duration(drives.minutes)}
        />
        <Metric
          size="lg"
          label={t("Energy used")}
          value={f.number(drives.usedKwh)}
          unit="kWh"
        />
        <Metric
          size="lg"
          label={t("Efficiency")}
          value={f.efficiencyNumber(whPerKm)}
          unit={f.units.efficiency}
          assessment={assessConsumption(
            whPerKm,
            ratedWhPerKm(car),
            f,
            drives.distanceKm,
          )}
        />
      </dl>

      <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 md:grid-cols-4">
        <Metric
          label={t("Charged")}
          value={f.number(charges.addedKwh)}
          unit="kWh"
          detail={`${charges.sessions} ${t(charges.sessions === 1 ? "session" : "sessions")}`}
        />
        <Metric
          label={t("Charging cost")}
          value={f.cost(charges.cost)}
          detail={
            costPer100 === null
              ? undefined
              : t("{0} per 100 {1}", f.cost(costPer100), f.units.distance)
          }
        />
        <Metric
          label={t("Top speed")}
          value={
            drives.speedMaxKmh === null
              ? "—"
              : f.number(f.speedValue(drives.speedMaxKmh) ?? 0)
          }
          unit={f.units.speed}
        />
        <Metric
          label={t("Longest drive")}
          value={
            drives.longestKm === null
              ? "—"
              : f.number(f.distanceValue(drives.longestKm) ?? 0)
          }
          unit={f.units.distance}
        />
      </dl>
    </>
  );
}
