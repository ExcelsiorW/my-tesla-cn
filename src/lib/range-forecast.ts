export type ForecastDrive = {
  endAt: Date;
  distanceKm: number;
  durationMin: number;
  energyKwh: number;
  outsideTempC: number | null;
};

type RangeEstimate = {
  rangeKm: number;
  lowKm: number;
  highKm: number;
  consumptionWhPerKm: number;
};

export type ForecastScenario = {
  sampleCount: number;
  distanceKm: number;
  estimate: RangeEstimate | null;
};

export type RangeForecast = {
  status:
    | "ready"
    | "insufficient-drives"
    | "missing-battery"
    | "stale-battery"
    | "missing-capacity";
  sampleCount: number;
  distanceKm: number;
  usableKwh: number | null;
  reservePercent: number;
  overall: RangeEstimate | null;
  scenarios: {
    temperature: ForecastScenario;
    city: ForecastScenario;
    highway: ForecastScenario;
  };
};

export type ForecastInput = {
  usableBatteryLevel: number | null;
  capacityKwh: number | null;
  reservePercent: number;
  temperatureC: number | null;
  batteryAt: Date | null;
  now: Date;
};

const dayMs = 86_400_000;
const historyMs = 90 * dayMs;
const batteryAgeMs = dayMs;
const futureToleranceMs = 5 * 60_000;
const minimumDrives = 3;
const minimumKm = 30;

function validDrive(drive: ForecastDrive, now: number): boolean {
  const at = new Date(drive.endAt).getTime();
  const speed = (drive.distanceKm * 60) / drive.durationMin;
  const consumption = (drive.energyKwh * 1000) / drive.distanceKm;
  return (
    Number.isFinite(at) &&
    at >= now - historyMs &&
    at <= now &&
    Number.isFinite(drive.distanceKm) &&
    drive.distanceKm >= 5 &&
    Number.isFinite(drive.durationMin) &&
    drive.durationMin >= 5 &&
    Number.isFinite(drive.energyKwh) &&
    speed >= 5 &&
    speed <= 150 &&
    consumption >= 50 &&
    consumption <= 600
  );
}

function quantile(sorted: number[], fraction: number): number {
  const index = (sorted.length - 1) * fraction;
  const lower = Math.floor(index);
  const share = index - lower;
  return sorted[lower] * (1 - share) + sorted[Math.ceil(index)] * share;
}

function scenario(
  drives: ForecastDrive[],
  energy: number | null,
): ForecastScenario {
  const distanceKm = drives.reduce((sum, drive) => sum + drive.distanceKm, 0);
  if (
    drives.length < minimumDrives ||
    distanceKm < minimumKm ||
    energy === null
  ) {
    return { sampleCount: drives.length, distanceKm, estimate: null };
  }
  const usedKwh = drives.reduce((sum, drive) => sum + drive.energyKwh, 0);
  const consumptionWhPerKm = (usedKwh * 1000) / distanceKm;
  const consumption = drives
    .map((drive) => (drive.energyKwh * 1000) / drive.distanceKm)
    .sort((a, b) => a - b);
  const rangeKm = (energy * 1000) / consumptionWhPerKm;
  return {
    sampleCount: drives.length,
    distanceKm,
    estimate: {
      rangeKm,
      lowKm: Math.min(rangeKm, (energy * 1000) / quantile(consumption, 0.9)),
      highKm: Math.max(rangeKm, (energy * 1000) / quantile(consumption, 0.1)),
      consumptionWhPerKm,
    },
  };
}

export function rangeForecast(
  drives: ForecastDrive[],
  input: ForecastInput,
): RangeForecast {
  const now = input.now.getTime();
  const accepted = Number.isFinite(now)
    ? drives.filter((drive) => validDrive(drive, now))
    : [];
  const reservePercent = Number.isFinite(input.reservePercent)
    ? Math.min(100, Math.max(0, input.reservePercent))
    : 0;
  const level = input.usableBatteryLevel;
  const capacity = input.capacityKwh;
  const batteryAt = input.batteryAt ? new Date(input.batteryAt).getTime() : NaN;
  const validLevel =
    level !== null && Number.isFinite(level) && level >= 0 && level <= 100;
  const validCapacity =
    capacity !== null && Number.isFinite(capacity) && capacity > 0;
  const fresh =
    Number.isFinite(batteryAt) &&
    Number.isFinite(now) &&
    batteryAt >= now - batteryAgeMs &&
    batteryAt <= now + futureToleranceMs;
  const usableKwh =
    validLevel && validCapacity && fresh
      ? (Math.max(0, level - reservePercent) / 100) * capacity
      : null;
  const all = scenario(accepted, usableKwh);
  const atTemperature =
    input.temperatureC !== null && Number.isFinite(input.temperatureC)
      ? accepted.filter(
          (drive) =>
            drive.outsideTempC !== null &&
            Number.isFinite(drive.outsideTempC) &&
            Math.abs(drive.outsideTempC - input.temperatureC!) <= 5,
        )
      : [];
  const temperature = scenario(atTemperature, usableKwh);
  const city = scenario(
    accepted.filter(
      (drive) => (drive.distanceKm * 60) / drive.durationMin < 50,
    ),
    usableKwh,
  );
  const highway = scenario(
    accepted.filter(
      (drive) => (drive.distanceKm * 60) / drive.durationMin >= 70,
    ),
    usableKwh,
  );
  const status =
    !validLevel || !Number.isFinite(batteryAt)
      ? "missing-battery"
      : !fresh
        ? "stale-battery"
        : !validCapacity
          ? "missing-capacity"
          : !all.estimate
            ? "insufficient-drives"
            : "ready";
  return {
    status,
    sampleCount: all.sampleCount,
    distanceKm: all.distanceKm,
    usableKwh,
    reservePercent,
    overall: all.estimate,
    scenarios: { temperature, city, highway },
  };
}
