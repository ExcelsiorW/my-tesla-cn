import type { BriefingCard } from "./app/contract";
import { batteryCapacity, type CapacityPoint } from "./insights";
import type { ReportWindow } from "./briefing-period";
import { metric } from "./briefing";
import type { Formatter } from "./format";
import type { RangeForecast, ForecastScenario } from "./range-forecast";
import type { ParkingAnalysis } from "./parking-analysis";

export function reserveChoice(input?: string | null) {
  return input === "0" ? 0 : input === "20" ? 20 : 10;
}

export function forecastCard(
  result: RangeForecast,
  outside: number | null,
  f: Formatter,
): BriefingCard {
  const { t } = f;
  const title = t("Personalized range");
  const estimate = result.overall;
  const evidence = t(
    "Last 90 days · {0} qualifying drives · {1}",
    result.sampleCount,
    f.distance(result.distanceKm),
  );
  if (!estimate) {
    const reason =
      result.status === "missing-battery"
        ? t("Waiting for a usable battery reading.")
        : result.status === "stale-battery"
          ? t(
              "The battery reading is over 24 hours old or has an invalid timestamp.",
            )
          : result.status === "missing-capacity"
            ? t("Waiting for a capacity estimate from charging history.")
            : t(
                "At least 3 qualifying drives totaling {0} are needed.",
                f.distance(30),
              );
    return { title, metrics: [], notes: [reason, evidence], warning: false };
  }
  const scenario = (label: string, group: ForecastScenario) =>
    metric(
      label,
      f.distance(group.estimate?.rangeKm),
      [
        group.sampleCount === 1
          ? t("1 drive")
          : t("{0} drives", group.sampleCount),
        f.distance(group.distanceKm),
      ].join(" · "),
    );
  const { city, highway, temperature } = result.scenarios;
  return {
    title,
    warning: false,
    metrics: [
      metric(
        t("Estimated range"),
        f.distance(estimate.rangeKm),
        t(
          "{0}% reserve · {1} available",
          result.reservePercent,
          f.energyFine(result.usableKwh),
        ),
      ),
      metric(
        t("Historical spread"),
        `${f.number(f.distanceValue(estimate.lowKm) ?? 0)}–${f.distance(estimate.highKm)}`,
        f.efficiency(estimate.consumptionWhPerKm),
      ),
      scenario(t("City · below {0}", f.speed(50)), city),
      scenario(t("Highway · {0} and up", f.speed(70)), highway),
      ...(outside === null
        ? []
        : [scenario(t("Near {0}", f.temperature(outside)), temperature)]),
    ],
    notes: [
      evidence,
      t(
        "Based on average trip speed and consumption. Each scenario needs 3 drives totaling {0}. Parked losses are excluded.",
        f.distance(30),
      ),
    ],
  };
}

export function parkingCard(
  analysis: ParkingAnalysis,
  f: Formatter,
): BriefingCard {
  const { t } = f;
  const title = t("Parked drain analysis");
  const row = analysis.latest;
  if (!row)
    return {
      title,
      metrics: [],
      warning: false,
      notes: [
        t("Waiting for a completed parking interval of at least 6 hours."),
      ],
    };
  const rate = (value: number) => t("{0}% per day", f.number(value, 1));
  const stamp = (date: Date) => `${f.date(date)} ${f.clock(date)}`;
  const warning = analysis.flagged.some(
    (s) => s.end.getTime() === row.end.getTime(),
  );
  const notes = [
    t("Latest stop · {0} – {1}", stamp(row.start), stamp(row.end)),
  ];
  if (warning)
    notes.unshift(
      t("Unusually high loss compared with this car’s earlier stops."),
    );
  if (analysis.baselineLevelPerDay === null)
    notes.push(t("More comparable stops are needed to detect unusual loss."));
  if (row.unknownS > 0)
    notes.push(t("No state records for {0}.", f.duration(row.unknownS / 60)));
  if (row.sentryEvents.length)
    notes.push(
      t(
        "Sentry Mode changes observed during this stop: {0}. This does not establish the cause of the drain.",
        row.sentryEvents
          .map(
            (e) =>
              `${f.clock(e.at)} ${e.value ? t("Sentry Mode on") : t("Sentry Mode off")}`,
          )
          .join(" · "),
      ),
    );
  for (const stop of analysis.flagged
    .filter((s) => s.end.getTime() !== row.end.getTime())
    .slice(0, 3)) {
    notes.push(
      t(
        "Earlier unusual stop · {0} · {1}% → {2}% in {3}",
        stamp(stop.start),
        stop.startLevel,
        stop.endLevel,
        f.span(stop.durationS / 60),
      ),
    );
  }
  return {
    title,
    warning,
    notes,
    metrics: [
      metric(
        t("Battery change"),
        `${row.startLevel}% → ${row.endLevel}%`,
        f.span(row.durationS / 60),
      ),
      row.levelLost < 0
        ? metric(t("Level increase"), `${-row.levelLost}%`)
        : metric(t("Loss rate"), rate(row.levelPerDay)),
      metric(
        t("Personal baseline"),
        analysis.baselineLevelPerDay === null
          ? "—"
          : rate(analysis.baselineLevelPerDay),
        t("{0} earlier stops", analysis.sampleCount),
      ),
      metric(t("Asleep"), f.duration(row.asleepS / 60)),
      metric(t("Offline"), f.duration(row.offlineS / 60)),
      metric(t("Online"), f.duration(row.onlineS / 60)),
    ],
  };
}

export function periodObservations(
  window: ReportWindow,
  parking: ParkingAnalysis,
  history: { capacity: CapacityPoint[]; usableKwhNew: number | null } | null,
  f: Formatter,
): string[] {
  const notes: string[] = [];
  const { t } = f;
  const stops = parking.flagged.filter(
    (stop) => stop.end >= window.start && stop.end < window.end,
  );
  if (stops.length)
    notes.push(
      t(
        "Unusual parked losses by end date · {0}",
        stops
          .map((stop) => t("{0} down {1}%", f.date(stop.end), stop.levelLost))
          .join(" · "),
      ),
    );
  if (!history) return notes;
  const before = (date: Date) =>
    batteryCapacity(
      history.capacity.filter((point) => point.at < date),
      history.usableKwhNew,
    );
  const start = before(window.start);
  const end = before(window.end);
  if (
    start &&
    end &&
    start.healthPercent !== null &&
    end.healthPercent !== null &&
    start.reference !== "provisional" &&
    start.referenceKwh === end.referenceKwh &&
    end.lastAt >= window.start
  ) {
    notes.push(
      t(
        "Estimated battery health · {0}% → {1}% · Last sample on {2}",
        f.number(start.healthPercent, 1),
        f.number(end.healthPercent, 1),
        f.date(end.lastAt),
      ),
    );
  }
  return notes;
}
