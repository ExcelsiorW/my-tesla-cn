"use client";

import { useT, useLanguage } from "@/components/language-provider";

import { Check, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useState, useTransition } from "react";
import {
  resetPreferences,
  savePreferences,
} from "@/app/cars/[carId]/settings/actions";
import { createFormatter } from "@/lib/format";
import { periods } from "@/lib/insights";
import {
  addressDetailOptions,
  autoCar,
  autoTimeZone,
  clockOptions,
  currencyOptions,
  distanceOptions,
  mapOptions,
  languageOptions,
  mapThemeOptions,
  motionOptions,
  numberStyleOptions,
  overviewKeys,
  placeNameOptions,
  pressureOptions,
  rangeOptions,
  refreshOptions,
  resolveTimeZone,
  tabKeys,
  temperatureOptions,
  themeOptions,
  weekStartOptions,
  type Preferences,
} from "@/lib/preferences";
import { previewRows } from "@/lib/settings-preview";
import type { SourceLinks } from "@/lib/project";
import { unitLabels } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  Choice,
  PriceInput,
  Select,
  SettingRow,
  SettingsSection,
  Toggle,
} from "./controls";
import { CalendarLinkPanel } from "./calendar-link";
import { CustomAlerts } from "./custom-alerts";
import { PairingCodePanel } from "./pairing-code";
import { SourceSection } from "./source-section";

const sections = [
  { id: "language", label: "Language" },
  { id: "units", label: "Units" },
  { id: "time", label: "Date and time" },
  { id: "numbers", label: "Numbers" },
  { id: "cost", label: "Charging cost" },
  { id: "location", label: "Location" },
  { id: "display", label: "Display" },
  { id: "tabs", label: "Tabs" },
  { id: "overview", label: "Overview" },
  { id: "mobile", label: "Mobile app" },
  { id: "alerts", label: "Alerts" },
  { id: "calendar", label: "Calendar" },
  { id: "source", label: "Source code" },
];

type Status = "idle" | "saving" | "saved" | "error";

function StatusChip({ status }: { status: Status }) {
  const t = useT();

  const content = {
    idle: null,
    saving: [
      <LoaderCircle key="i" className="size-3.5 animate-spin" />,
      t("Saving"),
    ],
    saved: [<Check key="i" className="size-3.5" />, t("Saved")],
    error: [<TriangleAlert key="i" className="size-3.5" />, t("Not saved")],
  }[status];
  return (
    <span role="status">
      {content && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded bg-card px-2.5 py-1 text-xs font-medium",
            status === "error" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}

export function SettingsForm({
  initial,
  defaults,
  car,
  cars,
  demo,
  timeZones,
  serverTimeZone,
  viewer,
  source,
}: {
  initial: Preferences;
  defaults: Preferences;
  car: { id: number; name: string };
  cars: { id: number; name: string }[];
  demo: boolean;
  timeZones: string[];
  serverTimeZone: string;
  viewer: string | null;
  source: SourceLinks;
}) {
  const t = useT();

  const [preferences, setPreferences] = useState(initial);
  const [status, setStatus] = useState<Status>("idle");
  const [, startTransition] = useTransition();
  const initialKey = JSON.stringify(initial);
  const [syncedKey, setSyncedKey] = useState(initialKey);
  if (initialKey !== syncedKey && status !== "saving") {
    setSyncedKey(initialKey);
    setPreferences(initial);
  }

  useLayoutEffect(() => () => setStatus("idle"), []);

  function commit(next: Preferences) {
    setPreferences(next);
    setStatus("saving");
    startTransition(async () => {
      const result = await savePreferences(next);
      setStatus(result.ok ? "saved" : "error");
    });
  }

  function set<K extends keyof Preferences>(key: K, value: Preferences[K]) {
    commit({ ...preferences, [key]: value });
  }

  function reset() {
    setPreferences(defaults);
    setStatus("saving");
    startTransition(async () => {
      const result = await resetPreferences();
      setStatus(result.ok ? "saved" : "error");
    });
  }

  const timeZone = resolveTimeZone(preferences, serverTimeZone);
  const f = createFormatter(preferences, timeZone, useLanguage());
  const labels = unitLabels(preferences);
  const efficiencyOptions = [
    { id: "wh-per-distance", label: `Wh/${labels.distance}` },
    { id: "kwh-per-100", label: `kWh/100 ${labels.distance}` },
    { id: "distance-per-kwh", label: `${labels.distance}/kWh` },
  ] as const;
  const dateOrderOptions = [
    { id: "day-month", label: t("8 Sep") },
    { id: "month-day", label: t("Sep 8") },
    { id: "iso", label: "2026-09-08" },
  ] as const;
  const clockChoices = clockOptions.map((option) => ({
    ...option,
    label: option.id === "24h" ? "14:05" : t("2:05 PM"),
  }));
  const timeZoneOptions = [
    { id: autoTimeZone, label: t("Automatic, {0}", serverTimeZone) },
    ...timeZones.map((zone) => ({
      id: zone,
      label: zone.replaceAll("_", " "),
    })),
  ];
  const carOptions = [
    { id: autoCar, label: t("The car that moved last") },
    ...cars.map((car) => ({ id: String(car.id), label: car.name })),
  ];
  const currencyChoices = currencyOptions.map((option) => ({
    ...option,
    label:
      option.id === "none"
        ? t(option.label)
        : `${t(option.label)}, ${option.id}`,
  }));
  const priceSuffix =
    preferences.currency === "none"
      ? t("per kWh")
      : `${preferences.currency}/kWh`;
  const decimalComma = preferences.numberStyle !== "comma-dot";

  return (
    <div className="pt-6 md:pt-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {viewer ? t("Saved for {0}", viewer) : t("Saved on this dashboard")}
          </p>
          <h1 className="mt-1 text-[32px] leading-[1.2] font-medium md:text-[40px]">
            {t("Settings")}
          </h1>
        </div>
        <StatusChip status={status} />
      </div>

      <section
        aria-label={t("Preview")}
        className="mt-8 rounded-xl border border-border p-5 md:p-6"
      >
        <p className="text-xs text-subtle">{t("Preview")}</p>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
          {previewRows(f).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{t(label)}</dt>
              <dd className="mt-0.5 font-medium tabular">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="mt-10 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10">
        <nav
          aria-label={t("Settings sections")}
          className="sticky top-24 hidden self-start lg:block"
        >
          <ul className="space-y-1 text-sm">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="block rounded px-3 py-1.5 text-muted-foreground transition-tesla hover:bg-card hover:text-foreground"
                >
                  {t(section.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-12">
          <SettingsSection id="language" title={t("Language")}>
            <SettingRow
              label={t("Web language")}
              control={
                <Choice
                  label={t("Web language")}
                  value={preferences.webLanguage}
                  options={languageOptions}
                  onChange={(value) => set("webLanguage", value)}
                />
              }
            />
          </SettingsSection>
          <SettingsSection
            id="units"
            title={t("Units")}
            description={t(
              "Every page, chart, and map label uses these units.",
            )}
          >
            <SettingRow
              label={t("Distance")}
              hint={t("Also sets speed, range, and elevation.")}
              control={
                <Choice
                  label={t("Distance")}
                  value={preferences.distance}
                  options={distanceOptions}
                  onChange={(value) => set("distance", value)}
                />
              }
            />
            <SettingRow
              label={t("Temperature")}
              control={
                <Choice
                  label={t("Temperature")}
                  value={preferences.temperature}
                  options={temperatureOptions}
                  onChange={(value) => set("temperature", value)}
                />
              }
            />
            <SettingRow
              label={t("Tire pressure")}
              control={
                <Choice
                  label={t("Tire pressure")}
                  value={preferences.pressure}
                  options={pressureOptions}
                  onChange={(value) => set("pressure", value)}
                />
              }
            />
            <SettingRow
              label={t("Efficiency")}
              hint={t("Energy for each distance, or distance for each kWh.")}
              control={
                <Choice
                  label={t("Efficiency")}
                  value={preferences.efficiency}
                  options={efficiencyOptions}
                  onChange={(value) => set("efficiency", value)}
                />
              }
            />
            <SettingRow
              label={t("Range")}
              hint={t(
                "Rated follows the official test figure. Ideal follows the older Tesla figure.",
              )}
              control={
                <Choice
                  label={t("Range")}
                  value={preferences.range}
                  options={rangeOptions}
                  onChange={(value) => set("range", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection id="time" title={t("Date and time")}>
            <SettingRow
              label={t("Time zone")}
              hint={t("Days, hours, and charts use this time zone.")}
              control={
                <Select
                  label={t("Time zone")}
                  value={preferences.timeZone}
                  options={timeZoneOptions}
                  onChange={(value) => set("timeZone", value)}
                />
              }
            />
            <SettingRow
              label={t("Clock")}
              control={
                <Choice
                  label={t("Clock")}
                  value={preferences.clock}
                  options={clockChoices}
                  onChange={(value) => set("clock", value)}
                />
              }
            />
            <SettingRow
              label={t("Date")}
              control={
                <Choice
                  label={t("Date")}
                  value={preferences.dateOrder}
                  options={dateOrderOptions}
                  onChange={(value) => set("dateOrder", value)}
                />
              }
            />
            <SettingRow
              label={t("First day of the week")}
              hint={t("Sets the weekly bars and the drive heat map.")}
              control={
                <Choice
                  label={t("First day of the week")}
                  value={preferences.weekStart}
                  options={weekStartOptions}
                  onChange={(value) => set("weekStart", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection id="numbers" title={t("Numbers")}>
            <SettingRow
              label={t("Number style")}
              control={
                <Choice
                  label={t("Number style")}
                  value={preferences.numberStyle}
                  options={numberStyleOptions}
                  onChange={(value) => set("numberStyle", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection
            id="cost"
            title={t("Charging cost")}
            description={t(
              "TeslaMate records a cost only for a charge in a geofence with a price. The app uses your price for the other charges.",
            )}
          >
            <SettingRow
              label={t("Currency")}
              hint={t("TeslaMate stores costs without a currency.")}
              control={
                <Select
                  label={t("Currency")}
                  value={preferences.currency}
                  options={currencyChoices}
                  onChange={(value) => set("currency", value)}
                />
              }
            />
            <SettingRow
              label={t("Price per kWh")}
              hint={t(
                "The app multiplies the energy from the charger by this price.",
              )}
              control={
                <PriceInput
                  label={t("Price per kWh")}
                  value={preferences.chargePrice}
                  suffix={priceSuffix}
                  decimalComma={decimalComma}
                  onChange={(value) => set("chargePrice", value)}
                />
              }
            />
            <SettingRow
              label={t("Fast charging price")}
              hint={t(
                "Optional. Replaces the price above at DC fast chargers.",
              )}
              control={
                <PriceInput
                  label={t("Fast charging price")}
                  value={preferences.fastChargePrice}
                  suffix={priceSuffix}
                  decimalComma={decimalComma}
                  onChange={(value) => set("fastChargePrice", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection
            id="location"
            title={t("Location")}
            description={t(
              "The data is a location history. Hide the maps before you share the screen.",
            )}
          >
            <SettingRow
              label={t("Place names")}
              hint={t("A geofence is a place that you name in TeslaMate.")}
              control={
                <Choice
                  label={t("Place names")}
                  value={preferences.placeNames}
                  options={placeNameOptions}
                  onChange={(value) => set("placeNames", value)}
                />
              }
            />
            <SettingRow
              label={t("Address detail")}
              control={
                <Choice
                  label={t("Address detail")}
                  value={preferences.addressDetail}
                  options={addressDetailOptions}
                  onChange={(value) => set("addressDetail", value)}
                />
              }
            />
            <SettingRow
              label={t("Maps")}
              control={
                <Choice
                  label={t("Maps")}
                  value={preferences.maps}
                  options={mapOptions}
                  onChange={(value) => set("maps", value)}
                />
              }
            />
            <SettingRow
              label={t("Map theme")}
              control={
                <Choice
                  label={t("Map theme")}
                  value={preferences.mapTheme}
                  options={mapThemeOptions}
                  onChange={(value) => set("mapTheme", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection id="display" title={t("Display")}>
            <SettingRow
              label={t("Theme")}
              control={
                <Choice
                  label={t("Theme")}
                  value={preferences.theme}
                  options={themeOptions}
                  onChange={(value) => set("theme", value)}
                />
              }
            />
            <SettingRow
              label={t("Motion")}
              hint={t("Reduced turns off the slides between screens.")}
              control={
                <Choice
                  label={t("Motion")}
                  value={preferences.motion}
                  options={motionOptions}
                  onChange={(value) => set("motion", value)}
                />
              }
            />
            <SettingRow
              inline
              label={t("Start screen")}
              hint={t("Show the T mark when the dashboard opens.")}
              control={
                <Toggle
                  label={t("Start screen")}
                  checked={preferences.splash}
                  onChange={(value) => set("splash", value)}
                />
              }
            />
            <SettingRow
              label={t("Live refresh")}
              hint={t(
                "Refreshes Overview, an active charge, and today\u2019s timeline while the tab is open.",
              )}
              control={
                <Choice
                  label={t("Live refresh")}
                  value={preferences.refresh}
                  options={refreshOptions}
                  onChange={(value) => set("refresh", value)}
                />
              }
            />
            <SettingRow
              label={t("Default period")}
              hint={t(
                "Battery, Stats, Places, and Charging insights open with this period.",
              )}
              control={
                <Choice
                  label={t("Default period")}
                  value={preferences.period}
                  options={periods}
                  onChange={(value) => set("period", value)}
                />
              }
            />
            <SettingRow
              label={t("Start car")}
              hint={t("The dashboard opens on this car.")}
              control={
                <Select
                  label={t("Start car")}
                  value={preferences.defaultCar}
                  options={carOptions}
                  onChange={(value) => set("defaultCar", value)}
                />
              }
            />
          </SettingsSection>

          <SettingsSection
            id="tabs"
            title={t("Tabs")}
            description={t("Overview and Settings always show.")}
          >
            {tabKeys.map((tab) => (
              <SettingRow
                inline
                key={tab.id}
                label={t(tab.label)}
                control={
                  <Toggle
                    label={t("Show {0}", t(tab.label))}
                    checked={preferences.tabs[tab.id]}
                    onChange={(value) =>
                      set("tabs", { ...preferences.tabs, [tab.id]: value })
                    }
                  />
                }
              />
            ))}
          </SettingsSection>

          <SettingsSection
            id="overview"
            title={t("Overview")}
            description={t("Choose the cards on the Overview page.")}
          >
            {overviewKeys.map((card) => (
              <SettingRow
                inline
                key={card.id}
                label={t(card.label)}
                control={
                  <Toggle
                    label={t("Show {0}", t(card.label))}
                    checked={preferences.overview[card.id]}
                    onChange={(value) =>
                      set("overview", {
                        ...preferences.overview,
                        [card.id]: value,
                      })
                    }
                  />
                }
              />
            ))}
          </SettingsSection>

          <SettingsSection
            id="mobile"
            title={t("Mobile app")}
            description={t("Connect the My Tesla app on a phone.")}
          >
            {demo ? (
              <p className="py-5 text-sm text-muted-foreground">
                {t(
                  "The demo needs no pairing. In the My Tesla app, press Open the demo.",
                )}
              </p>
            ) : (
              <PairingCodePanel carId={car.id} carName={car.name} />
            )}
          </SettingsSection>

          <SettingsSection id="alerts" title={t("Alerts")}>
            <CustomAlerts key={car.id} carId={car.id} />
          </SettingsSection>

          <SettingsSection
            id="calendar"
            title={t("Calendar")}
            description={t("Show the drives and charges in a calendar app.")}
          >
            {demo ? (
              <p className="py-5 text-sm text-muted-foreground">
                {t("The calendar link needs your own server.")}
              </p>
            ) : (
              <CalendarLinkPanel carId={car.id} carName={car.name} />
            )}
          </SettingsSection>

          <SourceSection links={source} />

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-8">
            <p className="max-w-md text-sm text-muted-foreground">
              {t(
                "The defaults come from the TeslaMate settings: {0}, {1}, {2}, and the {3} range.",
                unitLabels(defaults).distance,
                unitLabels(defaults).temperature,
                unitLabels(defaults).pressure,
                t(defaults.range),
              )}
            </p>
            <button
              type="button"
              onClick={reset}
              className="inline-flex h-10 items-center gap-2 rounded bg-card px-5 text-sm font-medium transition-tesla hover:bg-accent"
            >
              <RotateCcw className="size-4" />
              {t("Reset to defaults")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
