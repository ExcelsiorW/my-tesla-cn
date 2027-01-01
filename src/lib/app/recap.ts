import type { Formatter } from "../format";
import { recapCapacity, recapFigures, type Award } from "../recap-figures";
import type { RecapInput } from "../recap-sql";
import { monthName } from "../year-review";
import type {
  RecapOffer,
  RecapVehicle,
  RecapPage,
  RecapChapter,
  RecapBadge,
} from "./contract";
import { spokenLabel } from "./spoken";

type Figures = ReturnType<typeof recapFigures>;

function collection(x: Figures, f: Formatter, range: string) {
  const t = f.t;

  const distance = (km: number) =>
    f.units.distance === "km"
      ? f.distance(km)
      : f.number(f.distanceValue(km) ?? 0, 2) + " mi";
  const rules: [Award, string, string, (n: number) => string][] = [
    [
      "road",
      t("Open Road"),
      t("Travel {0} in total.", distance(1000)),
      f.distance,
    ],
    [
      "summit",
      t("Long Haul"),
      t("Cover {0} in one drive.", distance(200)),
      f.distance,
    ],
    ["days", t("Regular"), t("Drive on 30 different days."), f.number],
    [
      "loop",
      t("Familiar Roads"),
      t(
        "Complete the same route 20 times in one direction. Each drive must cover at least {0}.",
        distance(1),
      ),
      f.number,
    ],
    [
      "weekend",
      t("Weekender"),
      t("Drive on eight Saturdays or Sundays."),
      f.number,
    ],
    [
      "dawn",
      t("Early Bird"),
      t("Start five drives from {0} to before {1}.", f.hour(5), f.hour(9)),
      f.number,
    ],
    [
      "owl",
      t("Night Owl"),
      t(
        "Start a Tesla fast charge from {0} to before {1}.",
        f.hour(23),
        f.hour(7),
      ),
      f.number,
    ],
    [
      "compass",
      t("Explorer"),
      t("Finish drives at five known destinations."),
      f.number,
    ],
    [
      "city",
      t("City Lights"),
      t("Finish drives in four different cities."),
      f.number,
    ],
    [
      "climb",
      t("High Country"),
      t("Climb {0} in total.", f.elevation(5000)),
      f.elevation,
    ],
    [
      "regen",
      t("Second Wind"),
      t("Recover 1 kWh through regenerative braking."),
      f.energyFine,
    ],
    [
      "charger",
      t("Charge Stop"),
      t("Complete a fast charge with a confirmed Tesla charger."),
      f.number,
    ],
    ["pulse", t("Power Bank"), t("Add 100 kWh to the battery."), f.energyFine],
    ["plug", t("Plugged In"), t("Complete ten AC charges."), f.number],
    [
      "network",
      t("On the Grid"),
      t("Visit three distinct Tesla fast charging sites."),
      f.number,
    ],
    [
      "range",
      t("Range Finder"),
      t("Add {0} of {1} range across charges.", distance(1000), t(range)),
      f.distance,
    ],
    ["update", t("New Code"), t("Complete two software updates."), f.number],
    [
      "year",
      t("Full Circle"),
      t("Record a drive in each of the twelve months."),
      f.number,
    ],
  ];
  return rules
    .map(([id, name, rule, format]): RecapBadge => {
      const score = x.scores.get(id);
      const earned = score?.at ? f.date(score.at) : null;
      const value = score ? format(score.value) : "—";
      return {
        id,
        name,
        rule,
        earned,
        value,
        label: spokenLabel(
          [
            name,
            earned ? t("Earned {0}", earned) : t("Not earned"),
            value,
            rule,
          ],
          f.language,
        ),
      };
    })
    .sort((a, b) => Number(!!b.earned) - Number(!!a.earned));
}

export function recapPage(
  input: RecapInput,
  offer: RecapOffer,
  carName: string,
  f: Formatter,
  now: Date,
  range: "rated" | "ideal",
  vehicle: RecapVehicle | null = null,
): RecapPage {
  const t = f.t;

  const { drives, charges, updates } = input;
  const x = recapFigures(input, f.timeZone);
  const { year, endsAt } = offer;
  const chapters: RecapChapter[] = [];
  const chapter = (
    shot: RecapChapter["shot"],
    title: string,
    value: string,
    detail: string,
    rows: [string, string][],
  ) => {
    const facts = rows
      .filter(([, v]) => v !== "—")
      .map(([name, value]) => ({ name, value }));
    chapters.push({
      shot,
      title,
      value,
      detail,
      facts,
      label: spokenLabel(
        [title, value, detail, ...facts.flatMap((r) => [r.name, r.value])],
        f.language,
      ),
    });
  };
  const n = f.number,
    dist = f.distance,
    energy = f.energy;
  const count = (v: number, unit: string, plural = unit + "s") =>
    `${n(v)} ${t(v === 1 ? unit : plural)}`;
  const months = x.months.flatMap((m, index) => {
    if (!m.count && !m.charges) return [];
    const name = monthName(
      new Date(Date.UTC(year, index, 15)),
      f.timeZone,
      f.language,
    );
    const distance = dist(m.km),
      energy = f.energy(m.added),
      drives = count(m.count, "drive");
    return [
      {
        name,
        distance,
        energy,
        drives,
        label: spokenLabel(
          [name, distance, drives, energy + t(" added")],
          f.language,
        ),
      },
    ];
  });
  const clock = f.timeZone.replaceAll("_", " ");
  if (drives.length) {
    const best = x.months.reduce((a, b) => (b.km > a.km ? b : a));
    const name = monthName(
      new Date(Date.UTC(year, x.months.indexOf(best), 15)),
      f.timeZone,
      f.language,
    );
    chapter(
      "travel",
      t("On the road"),
      dist(x.km),
      t(
        "{0} across {1} with {2}.",
        count(drives.length, "drive"),
        count(x.activeDays, "day"),
        carName,
      ),
      [
        [t("Time on the road"), f.duration(x.minutes)],
        [t("Median drive"), dist(x.typical)],
      ],
    );
    if (x.peak && x.longest)
      chapter(
        "distance",
        t("Your biggest day"),
        dist(x.peak.km),
        t(
          "{0} led the year. {1} was the busiest month with {2}.",
          f.date(x.peak.at),
          name,
          dist(best.km),
        ),
        [
          [t("Longest drive"), dist(x.longest.km)],
          [t("On"), f.date(x.longest.at)],
        ],
      );
    chapter(
      "hour",
      t("Your busiest hour"),
      f.hour(x.hour),
      t(
        "{0} started in this hour. Times follow {1}.",
        count(x.starts, "drive"),
        clock,
      ),
      [
        [t("Morning starts"), n(x.early)],
        [t("Weekend days"), n(x.scores.get("weekend")?.value ?? 0)],
      ],
    );
    if (x.places || x.cities)
      chapter(
        "destinations",
        t("Places you reached"),
        x.places
          ? count(x.places, "destination")
          : count(x.cities, "city", "cities"),
        t(
          "Each known stop counts once. A return journey counts as a separate route.",
        ),
        [
          [t("Cities"), n(x.cities)],
          [t("Most trips on one route"), n(x.scores.get("loop")?.value ?? 0)],
        ],
      );
    if (x.up !== null)
      chapter(
        "ascent",
        t("Into the hills"),
        f.elevation(x.up),
        t(
          "Total climb across recorded drives. The temperatures are drive averages.",
        ),
        [
          [t("Coldest drive"), f.temperature(x.cold)],
          [t("Warmest drive"), f.temperature(x.warm)],
          [t("Total descent"), f.elevation(x.down)],
        ],
      );
    if (x.coverage || x.measured)
      chapter(
        "recovery",
        x.coverage ? t("Back to the battery") : t("Energy on the road"),
        x.coverage ? f.energyFine(x.recovered) : energy(x.used),
        x.coverage
          ? t(
              "Estimated recovery from power samples on {0}. Gaps over five minutes do not count.",
              count(x.coverage, "drive"),
            )
          : t("Estimated from the change in range on drives with readings."),
        [
          [
            t("Average use"),
            x.measured ? f.efficiency((x.used * 1000) / x.measured) : "—",
          ],
          [t("Distance with readings"), x.measured ? dist(x.measured) : "—"],
        ],
      );
  }
  if (charges.length) {
    const unknown = charges.length - x.ac - x.dc;
    const mix = unknown
      ? t("{0} with unknown type.", count(unknown, "charge"))
      : t(
          "AC charging supplied {0}% of the energy.",
          n((x.acKwh / x.added) * 100, 1),
        );
    chapter(
      "plugged",
      t("Energy added"),
      energy(x.added),
      t("{0} this year. {1}", count(charges.length, "charge"), mix),
      [
        [`AC · ${count(x.ac, "charge")}`, energy(x.acKwh)],
        [`DC · ${count(x.dc, "charge")}`, energy(x.dcKwh)],
      ],
    );
    if (x.tesla)
      chapter(
        "network",
        t("Tesla fast charging"),
        energy(x.teslaKwh),
        t(
          "{0} with a confirmed Tesla charger. Night runs from {1} to before {2}.",
          count(x.tesla, "charge"),
          f.hour(23),
          f.hour(7),
        ),
        [
          [t("Night starts"), n(x.night)],
          [t("Known sites"), n(x.scores.get("network")?.value ?? 0)],
        ],
      );
    if (x.biggest)
      chapter(
        "charge",
        t("Your biggest charge"),
        energy(x.biggest.added),
        t(
          "{0} · {1} of charge time across the year.",
          f.date(x.biggest.at),
          f.duration(x.chargeMinutes),
        ),
        [
          [
            range === "ideal" ? t("Ideal range added") : t("Rated range added"),
            dist(x.gain),
          ],
          [
            t("Median end level"),
            x.endLevel === null ? "—" : n(x.endLevel) + "%",
          ],
        ],
      );
    const capacity = recapCapacity(input.capacity);
    if (capacity)
      chapter(
        "capacity",
        t("Battery capacity"),
        f.energyFine(capacity.nowKwh),
        t(
          "An estimate from up to five recent charges. Each comparison uses this year’s readings.",
        ),
        [
          [t("Best estimate"), f.energyFine(capacity.bestKwh)],
          [
            t("Share of best"),
            capacity.shareOfBest === null
              ? "—"
              : n(capacity.shareOfBest, 1) + "%",
          ],
        ],
      );
    if (x.priced)
      chapter(
        "cost",
        t("Known charge costs"),
        f.cost(x.cost),
        t(
          "Prices cover {0} of {1}. The total excludes missing prices.",
          n(x.priced),
          count(charges.length, "charge"),
        ),
        [
          [t("Estimated prices"), n(x.estimated)],
          [t("Missing prices"), n(charges.length - x.priced)],
        ],
      );
  }
  if (updates.length)
    chapter(
      "software",
      t("New on board"),
      count(updates.length, "update"),
      t("Software updates that finished this year."),
      [
        [t("Latest version"), updates.at(-1)!.version],
        [t("Installed"), f.date(updates.at(-1)!.at)],
      ],
    );
  const badges = chapters.length ? collection(x, f, range) : [];
  const earned = badges.filter((b) => b.earned).length;
  const summary = t("{0} of {1} badges", n(earned), n(badges.length));
  if (chapters.length)
    chapter(
      "collection",
      t("Your collection"),
      summary,
      t("Explore the milestones {0} reached this year.", carName),
      [],
    );
  return {
    vehicle,
    title: `${carName} · ${year}`,
    animate: f.settings.motion !== "reduced",
    subtitle: t("Through {0} · {1}", f.date(now), clock),
    year,
    endsAt,
    chapters,
    months,
    badges,
    collection: summary,
    empty: chapters.length
      ? null
      : t(
          "No completed drives, charges or software updates for {0} in {1} yet.",
          carName,
          year,
        ),
  };
}
