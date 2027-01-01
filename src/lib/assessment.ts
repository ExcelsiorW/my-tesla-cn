import { english, type Translate } from "./language";
import type { Formatter } from "./format";
import { leakTrend, type SlowLeak } from "./tire-leak";

export type Tone = "good" | "typical" | "warning" | "bad";

export type Assessment = {
  tone: Tone;
  verdict: string;
  expected: string;
  meaning: string;
};

export const toneClass: Record<Tone, string> = {
  good: "text-good",
  typical: "",
  warning: "text-warning",
  bad: "text-bad",
};

export function assessmentTitle(assessment: Assessment): string {
  return `${assessment.verdict}. ${assessment.meaning}`;
}

function percent(value: number): string {
  return `${Math.round(value)}%`;
}

export function ratedWhPerKm(car: {
  efficiencyKwhPerKm: number | null;
}): number | null {
  return car.efficiencyKwhPerKm === null || car.efficiencyKwhPerKm <= 0
    ? null
    : car.efficiencyKwhPerKm * 1000;
}

const minimumDriveKm = 3;
const clearlyBelowRated = 0.97;
const typicalExtraUse = 0.35;

export function assessConsumption(
  whPerKm: number | null,
  ratedWhPerKm: number | null,
  f: Formatter,
  distanceKm: number | null = null,
): Assessment | null {
  const t = f.t;

  if (whPerKm === null || ratedWhPerKm === null || ratedWhPerKm <= 0) {
    return null;
  }
  if (distanceKm !== null && distanceKm < minimumDriveKm) return null;
  const ratio = whPerKm / ratedWhPerKm;
  const change = Math.round(Math.abs(ratio - 1) * 100);
  const expected = t(
    "The rated value of this car is {0}. On real roads, most cars use 15 to 35% more.",
    f.efficiency(ratedWhPerKm),
  );
  if (ratio <= clearlyBelowRated) {
    return {
      tone: "good",
      verdict: t("Better than rated"),
      expected,
      meaning: t("You used {0}% less energy than the rated value.", change),
    };
  }
  if (ratio <= 1 + typicalExtraUse) {
    return {
      tone: "typical",
      verdict: t("Typical"),
      expected,
      meaning:
        change === 0
          ? t("You used the rated amount of energy.")
          : ratio < 1
            ? t("You used {0}% less energy than the rated value.", change)
            : t(
                "You used {0}% more energy than the rated value. This is normal on real roads.",
                change,
              ),
    };
  }
  return {
    tone: "bad",
    verdict: t("High"),
    expected,
    meaning: t(
      "You used {0}% more energy than the rated value. Cold weather, high speed, short trips, and heating raise the use.",
      change,
    ),
  };
}

const healthCurve: readonly (readonly [number, number])[] = [
  [0, 100],
  [50_000, 95],
  [320_000, 85],
];

export function expectedHealth(odometerKm: number): number {
  const km = Math.max(0, odometerKm);
  for (let index = 1; index < healthCurve.length; index += 1) {
    const [toKm, toHealth] = healthCurve[index];
    if (km <= toKm || index === healthCurve.length - 1) {
      const [fromKm, fromHealth] = healthCurve[index - 1];
      const slope = (toHealth - fromHealth) / (toKm - fromKm);
      return Math.max(0, fromHealth + slope * (km - fromKm));
    }
  }
  return 100;
}

export function assessBatteryHealth(
  healthPercent: number | null,
  odometerKm: number | null,
  f: Formatter,
): Assessment | null {
  const t = f.t;

  if (healthPercent === null || odometerKm === null) return null;
  const share = (value: number) => `${f.number(value, 1)}%`;
  const average = expectedHealth(odometerKm);
  const gap = healthPercent - average;
  const points = Math.round(Math.abs(gap));
  const under = t(
    "{0} {1} under the average",
    points,
    t(points === 1 ? "point" : "points"),
  );
  const expected = t(
    "About {0} at {1}. Tesla fleet data shows about 85% after 320,000 km for Model 3 and Model Y.",
    share(average),
    f.distance(odometerKm),
  );
  if (gap >= 0) {
    return {
      tone: "good",
      verdict: t("At or above average"),
      expected,
      meaning: t(
        "Your battery keeps {0} of its capacity, at or above the average for this distance.",
        share(healthPercent),
      ),
    };
  }
  if (gap >= -1) {
    return {
      tone: "good",
      verdict: t("At average"),
      expected,
      meaning: t(
        "Your battery keeps {0} of its capacity, within 1 point of the average for this distance.",
        share(healthPercent),
      ),
    };
  }
  if (gap >= -6) {
    return {
      tone: "typical",
      verdict: t("Close to average"),
      expected,
      meaning: t(
        "Your battery keeps {0}, {1}. The estimate can move by 2 to 3 points.",
        share(healthPercent),
        under,
      ),
    };
  }
  return {
    tone: "bad",
    verdict: t("Below average"),
    expected,
    meaning: t(
      "Your battery keeps {0}, {1} for this distance. A Tesla service center can test the battery.",
      share(healthPercent),
      under,
    ),
  };
}

export function assessChargingEfficiency(
  efficiencyPercent: number | null,
  fast: boolean,
  t: Translate = english,
): Assessment | null {
  if (efficiencyPercent === null) return null;
  const [low, high] = fast ? [88, 95] : [80, 90];
  const expected = fast
    ? t(
        "A DC fast charge usually stores 92 to 97% of the energy from the charger.",
      )
    : t(
        "An AC charge usually stores 85 to 92% of the energy from the wall. ADAC measured 85% at a household socket and 92% at an 11 kW wallbox for a Model 3.",
      );
  const lost = percent(100 - efficiencyPercent);
  if (efficiencyPercent >= high) {
    return {
      tone: "good",
      verdict: t("Low losses"),
      expected,
      meaning: t(
        "{0} of the energy went into the battery. Only {1} became heat.",
        percent(efficiencyPercent),
        lost,
      ),
    };
  }
  if (efficiencyPercent >= low) {
    return {
      tone: "typical",
      verdict: t("Normal losses"),
      expected,
      meaning: t(
        "{0} of the energy went into the battery, and {1} became heat.",
        percent(efficiencyPercent),
        lost,
      ),
    };
  }
  return {
    tone: "bad",
    verdict: t("High losses"),
    expected,
    meaning: t(
      "Only {0} of the energy went into the battery. A low charging power, a cold battery, or a car that stays awake adds losses.",
      percent(efficiencyPercent),
    ),
  };
}

export function assessIdleLoss(
  levelPerDay: number | null,
  f: Formatter,
): Assessment | null {
  const t = f.t;

  if (levelPerDay === null) return null;
  const expected = t(
    "A parked Tesla that sleeps loses about 1% a day. Sentry Mode and Cabin Overheat Protection raise the loss to 3 to 5% a day.",
  );
  const loss = `${f.number(levelPerDay, 1)}%`;
  if (levelPerDay <= 1) {
    return {
      tone: "good",
      verdict: t("Low drain"),
      expected,
      meaning: t("The car lost {0} a day while it stood parked.", loss),
    };
  }
  if (levelPerDay <= 3) {
    return {
      tone: "typical",
      verdict: t("Normal drain"),
      expected,
      meaning: t("The car lost {0} a day while it stood parked.", loss),
    };
  }
  return {
    tone: "bad",
    verdict: t("High drain"),
    expected,
    meaning: t(
      "The car lost {0} a day while it stood parked. Check Sentry Mode, Cabin Overheat Protection, and apps that wake the car.",
      loss,
    ),
  };
}

export function assessIdlePower(
  watts: number | null,
  f: Formatter,
): Assessment | null {
  const t = f.t;

  if (watts === null) return null;
  const expected = t(
    "A sleeping Tesla uses about 10 to 30 W. Sentry Mode uses about 100 to 350 W.",
  );
  const power = `${f.number(Math.round(watts))} W`;
  if (watts <= 30) {
    return {
      tone: "good",
      verdict: t("Low power"),
      expected,
      meaning: t("The car used {0} on average while it stood parked.", power),
    };
  }
  if (watts <= 150) {
    return {
      tone: "typical",
      verdict: t("Normal power"),
      expected,
      meaning: t("The car used {0} on average while it stood parked.", power),
    };
  }
  return {
    tone: "bad",
    verdict: t("High power"),
    expected,
    meaning: t(
      "The car used {0} on average while it stood parked. Sentry Mode, Cabin Overheat Protection, or an app that keeps the car awake uses this power.",
      power,
    ),
  };
}

export function assessAsleep(
  share: number | null,
  t: Translate = english,
): Assessment | null {
  if (share === null) return null;
  const expected = t(
    "With Sentry Mode off, a parked Tesla sleeps 80% of the time or more.",
  );
  const asleep = percent(share * 100);
  if (share >= 0.8) {
    return {
      tone: "good",
      verdict: t("Sleeps well"),
      expected,
      meaning: t("The car slept {0} of the parked time.", asleep),
    };
  }
  if (share >= 0.4) {
    return {
      tone: "typical",
      verdict: t("Sleeps part of the time"),
      expected,
      meaning: t("The car slept {0} of the parked time.", asleep),
    };
  }
  return {
    tone: "bad",
    verdict: t("Stays awake"),
    expected,
    meaning: t(
      "The car slept only {0} of the parked time. Sentry Mode, Cabin Overheat Protection, or an app keeps it awake.",
      asleep,
    ),
  };
}

const recommendedBar = 2.9;
const setAtCelsius = 20;
const barPerCelsius = 0.0689476 / 6;

function expectedTireBar(outsideCelsius: number | null): number {
  if (outsideCelsius === null) return recommendedBar;
  return recommendedBar + (outsideCelsius - setAtCelsius) * barPerCelsius;
}

export function assessTirePressure(
  bar: number | null,
  f: Formatter,
  outsideCelsius: number | null = null,
): Assessment | null {
  const t = f.t;

  if (bar === null) return null;
  const target = expectedTireBar(outsideCelsius);
  const low = Math.min(target, recommendedBar);
  const high = Math.max(target, recommendedBar);
  const gap = bar < low ? bar - low : bar > high ? bar - high : 0;
  const off = Math.abs(gap);
  const temperature = f.temperature(outsideCelsius);
  const edge = (value: number) =>
    value === recommendedBar
      ? t("the recommended value")
      : t("the {0} expected at {1}", f.pressure(value), temperature);
  const atTemperature =
    outsideCelsius === null || f.pressure(target) === f.pressure(recommendedBar)
      ? ""
      : t(
          " At {0} outside, a tire set to {1} at {2} reads about {3}.",
          temperature,
          f.pressure(recommendedBar),
          f.temperature(setAtCelsius),
          f.pressure(target),
        );
  const coldAdvice =
    target < recommendedBar - 0.15
      ? t(
          " Tesla still asks for {0} cold in any weather.",
          f.pressure(recommendedBar),
        )
      : "";
  const expected = t(
    "Tesla gives {0} cold for most Model 3 and Model Y wheels. The label in the door frame gives the value for your wheels. The pressure changes about {1} for each 6 °C (10 °F) of outside temperature, and warm tires read up to {2} more.{3}{4}",
    f.pressure(recommendedBar),
    f.pressure(barPerCelsius * 6),
    f.pressure(0.3),
    atTemperature,
    coldAdvice,
  );
  const side = t(
    "{0} {1} {2}",
    f.pressure(off),
    t(gap < 0 ? "under" : "over"),
    edge(gap < 0 ? low : high),
  );
  if (off <= 0.15) {
    const range = t("{0} to {1}", f.pressure(low), f.pressure(high));
    return {
      tone: "good",
      verdict: t("Correct pressure"),
      expected,
      meaning:
        f.pressure(low) === f.pressure(high)
          ? t("{0} is close to the recommended value.", f.pressure(bar))
          : t(
              "{0} is in the range for {1}: {2}.",
              f.pressure(bar),
              temperature,
              range,
            ),
    };
  }
  if (off <= 0.35) {
    return {
      tone: "typical",
      verdict: t("Slightly off"),
      expected,
      meaning: t("{0} is {1}.", f.pressure(bar), side),
    };
  }
  return {
    tone: "bad",
    verdict: t("Check the pressure"),
    expected,
    meaning: t(
      "{0} is {1}. A correct pressure saves energy and tire wear.",
      f.pressure(bar),
      side,
    ),
  };
}

export function assessTire(
  tire: SlowLeak["tire"],
  bar: number | null,
  leaks: SlowLeak[],
  f: Formatter,
  outsideCelsius: number | null = null,
): Assessment | null {
  const t = f.t;

  const pressure = assessTirePressure(bar, f, outsideCelsius);
  const leak = leaks.find((item) => item.tire === tire);
  if (!pressure || !leak) return pressure;
  const meaning = t(
    "{0} The tire is {1}",
    pressure.meaning,
    leakTrend(leak, (value) => f.pressure(value), f.t),
  );
  return pressure.tone === "bad"
    ? { ...pressure, meaning }
    : {
        ...pressure,
        tone: "warning",
        verdict: t("Possible slow leak"),
        meaning,
      };
}

export function assessBatteryLevel(
  level: number | null,
  charging: boolean,
  t: Translate = english,
): Assessment | null {
  if (level === null) return null;
  const expected = t(
    "Tesla advises to keep the battery above 20% in daily use, and to charge before it gets low.",
  );
  if (level < 20 && !charging) {
    return {
      tone: "bad",
      verdict: t("Low battery"),
      expected,
      meaning: t("{0}% is left. Charge soon.", Math.round(level)),
    };
  }
  return {
    tone: "typical",
    verdict: charging ? t("Charging") : t("Normal level"),
    expected,
    meaning: t("{0}% is left.", Math.round(level)),
  };
}

export function assessVoltage(
  volts: number | null,
  fast: boolean,
  t: Translate = english,
): Assessment | null {
  if (volts === null || fast) return null;
  const expected = t(
    "The grid gives 230 V with a tolerance of 10%, so 207 to 253 V, under the EN 50160 norm.",
  );
  const value = `${Math.round(volts)} V`;
  if (volts < 207) {
    return {
      tone: "bad",
      verdict: t("Low voltage"),
      expected,
      meaning: t(
        "{0} is under 207 V. A long or thin cable, or a weak supply, lowers the voltage and slows the charge.",
        value,
      ),
    };
  }
  if (volts > 253) {
    return {
      tone: "bad",
      verdict: t("High voltage"),
      expected,
      meaning: t("{0} is over 253 V, above the grid norm.", value),
    };
  }
  return {
    tone: "typical",
    verdict: t("Normal voltage"),
    expected,
    meaning: t("{0} is in the normal range.", value),
  };
}
