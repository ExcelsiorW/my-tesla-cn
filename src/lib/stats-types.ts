export type BucketUnit = "day" | "week" | "month";

export type StatsBucket = {
  at: Date;
  distanceKm: number;
  minutes: number;
  usedKwh: number;
  chargedKwh: number;
  cost: number | null;
  outsideC: number | null;
  cabinC: number | null;
};

export type DriveTotals = {
  drives: number;
  distanceKm: number;
  minutes: number;
  usedKwh: number;
  speedMaxKmh: number | null;
  longestKm: number | null;
};

export type ChargeTotals = {
  sessions: number;
  addedKwh: number;
  cost: number | null;
  estimatedCosts: number;
};

export type EfficiencyPoint = {
  temperature: number;
  distanceKm: number;
  usedKwh: number;
};

export type PressurePoint = {
  at: Date;
  frontLeft: number | null;
  frontRight: number | null;
  rearLeft: number | null;
  rearRight: number | null;
};

export type SoftwareUpdate = {
  id?: number;
  version: string;
  startAt: Date;
  endAt: Date | null;
};
