import { isCommuteWindow } from "../../../shared/commute-window";
import { appTranslate, type AppLanguage } from "@/i18n/language";
import { chapterViews } from "../../../shared/recap-photos";
import type {
  AppMe,
  BriefingPage,
  AppUser,
  CustomAlertPreview,
  CustomAlertsPage,
  CommutePage,
  CarIdentity,
  CarList,
  ChargeDetail,
  ChargeList,
  DriveDetail,
  DriveList,
  InsightPage,
  OverviewPage,
  OtaReportPage,
  PairClaim,
  PairStatus,
  PushCatalog,
  RecapPage,
  ReportPage,
  SettingsPage,
  TimelinePage,
  TripDetail,
  YearPage,
} from "@contract";

type Shape = Record<string, unknown>;

const knownServerErrors = new Set([
  "The demo needs no pairing.",
  "Too many tries. Wait a while.",
  "This code does not work. If the page on the web now asks to allow a phone, press Deny there, then show a new code.",
  "The pairing ended. Scan a new code on the web.",
  "The recap opens in December.",
  "Send a JSON body with a key and a value.",
  "The server does not know this value.",
  "Push alerts need the MQTT feed.",
  "Send a JSON body with an Expo push token and events.",
  "Another signed-in phone uses this push token.",
  "Send a JSON body with an Expo push token.",
  "Turn on an alert on this phone first.",
]);

function translateServerError(message: string, language: AppLanguage): string {
  return knownServerErrors.has(message)
    ? appTranslate(language, message)
    : message;
}

export function responseProblem(
  status: number,
  contentType: string | null,
  serverMessage: string | null,
  language: AppLanguage = "en",
): string | null {
  const t = (key: string, ...values: (string | number)[]) =>
    appTranslate(language, key, ...values);
  if (status === 401 || status === 403) {
    return t(
      "The server refused the request. Pair this phone from Settings on the web.",
    );
  }
  if (status === 404) {
    return t(
      "The server does not know this request. Update My Tesla on the server.",
    );
  }
  if (status >= 400 && status < 500) {
    return serverMessage
      ? translateServerError(serverMessage, language)
      : t("The server refused the request ({0}).", status);
  }
  if (status >= 500) return t("The server failed. Try again later.");
  if (status !== 204 && !contentType?.includes("application/json")) {
    return t(
      "The server answered with a login page. A proxy in front of My Tesla asks for its own login, so let the app through.",
    );
  }
  return null;
}

function isRecord(value: unknown): value is Shape {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function shaped<T>(value: unknown, test: (shape: Shape) => boolean): T | null {
  return isRecord(value) && test(value) ? (value as T) : null;
}

function isCar(value: unknown): value is CarIdentity {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    typeof value.name === "string" &&
    typeof value.model === "string"
  );
}

export function carList(value: unknown): CarList | null {
  if (!isRecord(value) || !Array.isArray(value.cars)) return null;
  if (!value.cars.every(isCar)) return null;
  const defaultCarId =
    typeof value.defaultCarId === "number" ? value.defaultCarId : null;
  return { cars: value.cars, defaultCarId };
}

export function pushCatalog(value: unknown): PushCatalog | null {
  if (!isRecord(value) || typeof value.enabled !== "boolean") return null;
  if (!Array.isArray(value.events)) return null;
  const valid = value.events.every(
    (event) =>
      isRecord(event) &&
      typeof event.id === "string" &&
      typeof event.title === "string" &&
      typeof event.description === "string",
  );
  return valid ? (value as PushCatalog) : null;
}

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;

function isOptionalLegend(value: unknown): boolean {
  return (
    value === undefined ||
    (Array.isArray(value) &&
      value.every(
        (entry) =>
          isRecord(entry) &&
          typeof entry.kind === "string" &&
          typeof entry.label === "string",
      ))
  );
}

function isOptionalText(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isOptionalLastActive(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    (isRecord(value) &&
      typeof value.day === "string" &&
      dayPattern.test(value.day) &&
      typeof value.title === "string" &&
      typeof value.detail === "string")
  );
}

const listShape = (shape: Shape) =>
  Array.isArray(shape.summary) && Array.isArray(shape.sections);

export const overviewPage = (value: unknown) =>
  shaped<OverviewPage>(
    value,
    (shape) =>
      (shape.briefing === undefined ||
        (isRecord(shape.briefing) &&
          typeof shape.briefing.title === "string" &&
          typeof shape.briefing.subtitle === "string")) &&
      validOffer(shape.recap) &&
      isRecord(shape.car) &&
      isRecord(shape.activity) &&
      Array.isArray(shape.callouts) &&
      Array.isArray(shape.menu) &&
      Array.isArray(shape.stats) &&
      (!isRecord(shape.today) || isOptionalLegend(shape.today.legend)) &&
      (!isRecord(shape.location) ||
        (isOptionalText(shape.location.place) &&
          isOptionalText(shape.location.since))),
  );

export const driveList = (value: unknown) =>
  shaped<DriveList>(value, listShape);

export const chargeList = (value: unknown) =>
  shaped<ChargeList>(value, listShape);

export const driveDetail = (value: unknown) =>
  shaped<DriveDetail>(
    value,
    (shape) =>
      typeof shape.title === "string" &&
      Array.isArray(shape.stats) &&
      Array.isArray(shape.charts),
  );

export const tripDetail = (value: unknown) =>
  shaped<TripDetail>(
    value,
    (shape) => typeof shape.title === "string" && Array.isArray(shape.steps),
  );

export const chargeDetail = (value: unknown) =>
  shaped<ChargeDetail>(
    value,
    (shape) =>
      typeof shape.title === "string" &&
      Array.isArray(shape.hero) &&
      Array.isArray(shape.charts),
  );

const chartAxes = ["date", "distance"];
const chartTemperatures = ["all", "cold", "warm", "unknown"];
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
function validChartAxis(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.domain) &&
    value.domain.length === 2 &&
    value.domain.every(finite) &&
    Array.isArray(value.ticks) &&
    value.ticks.every(
      (tick: unknown) =>
        isRecord(tick) && finite(tick.value) && typeof tick.label === "string",
    )
  );
}
function validOptionChart(value: unknown): boolean {
  if (
    !isRecord(value) ||
    typeof value.title !== "string" ||
    typeof value.locale !== "string" ||
    (value.caption !== undefined && typeof value.caption !== "string") ||
    !validChartAxis(value.x) ||
    !validChartAxis(value.left) ||
    (value.right !== null && !validChartAxis(value.right)) ||
    !Array.isArray(value.series) ||
    !Array.isArray(value.points)
  )
    return false;
  const series = value.series;
  return (
    series.length > 0 &&
    value.points.length >= 2 &&
    series.every(
      (item: unknown) =>
        isRecord(item) &&
        typeof item.key === "string" &&
        typeof item.label === "string" &&
        typeof item.unit === "string" &&
        ["chart1", "chart2", "chart3", "chart4", "chart5", "charge"].includes(
          String(item.color),
        ) &&
        ["area", "line", "bar", "dot"].includes(String(item.kind)) &&
        (item.axis === "left" ||
          (item.axis === "right" && value.right !== null)) &&
        finite(item.digits) &&
        Number.isInteger(item.digits) &&
        item.digits >= 0 &&
        item.digits <= 10 &&
        (item.dash === undefined ||
          ["solid", "dashed", "dotted", "dashDot"].includes(String(item.dash))),
    ) &&
    value.points.every(
      (point: unknown) =>
        isRecord(point) &&
        finite(point.x) &&
        typeof point.label === "string" &&
        Array.isArray(point.values) &&
        point.values.length === series.length &&
        point.values.every((n: unknown) => n === null || finite(n)),
    )
  );
}
function validChartOptions(value: Shape): boolean {
  const choices = (items: unknown, ids: string[]) =>
    Array.isArray(items) &&
    items.length === ids.length &&
    items.every(
      (item: unknown) =>
        isRecord(item) &&
        typeof item.id === "string" &&
        ids.includes(item.id) &&
        typeof item.label === "string",
    ) &&
    new Set(items.map((item) => item.id)).size === ids.length;
  return (
    typeof value.axisLabel === "string" &&
    typeof value.temperatureLabel === "string" &&
    typeof value.empty === "string" &&
    choices(value.axes, chartAxes) &&
    choices(value.temperatures, chartTemperatures) &&
    Array.isArray(value.charts) &&
    value.charts.length === chartAxes.length * chartTemperatures.length &&
    value.charts.every(
      (item: unknown) =>
        isRecord(item) &&
        typeof item.axis === "string" &&
        chartAxes.includes(item.axis) &&
        typeof item.temperature === "string" &&
        chartTemperatures.includes(item.temperature) &&
        (item.chart === null || validOptionChart(item.chart)),
    ) &&
    new Set(value.charts.map((item) => `${item.axis}:${item.temperature}`))
      .size === value.charts.length
  );
}

export const insightPage = (value: unknown) =>
  shaped<InsightPage>(
    value,
    (shape) =>
      typeof shape.title === "string" &&
      Array.isArray(shape.hero) &&
      Array.isArray(shape.sections) &&
      shape.sections.every(
        (section: unknown) =>
          isRecord(section) &&
          Array.isArray(section.panels) &&
          section.panels.every(
            (panel: unknown) =>
              isRecord(panel) &&
              Array.isArray(panel.blocks) &&
              panel.blocks.every(
                (block: unknown) =>
                  isRecord(block) &&
                  (block.kind !== "chart-options" || validChartOptions(block)),
              ),
          ),
      ),
  );

function isOtaTarget(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.kind === "drive" || value.kind === "charge") &&
    typeof value.id === "number" &&
    Number.isSafeInteger(value.id) &&
    value.id > 0
  );
}

export const otaReportPage = (value: unknown) =>
  shaped<OtaReportPage>(
    value,
    (shape) =>
      typeof shape.title === "string" &&
      typeof shape.subtitle === "string" &&
      (shape.days === 7 || shape.days === 14 || shape.days === 30) &&
      typeof shape.updated === "string" &&
      typeof shape.note === "string" &&
      Array.isArray(shape.panels) &&
      shape.panels.every(
        (panel) =>
          isRecord(panel) &&
          typeof panel.title === "string" &&
          Array.isArray(panel.blocks) &&
          panel.blocks.every(
            (block: unknown) =>
              isRecord(block) &&
              ((block.kind === "note" && typeof block.text === "string") ||
                (block.kind === "records" &&
                  Array.isArray(block.rows) &&
                  block.rows.every(
                    (row: unknown) =>
                      isRecord(row) &&
                      typeof row.key === "string" &&
                      typeof row.title === "string" &&
                      (row.target === null || isOtaTarget(row.target)) &&
                      (row.detail === null || typeof row.detail === "string") &&
                      (row.note === null || typeof row.note === "string") &&
                      (row.value === null || typeof row.value === "string") &&
                      row.rank === null &&
                      row.badge === null &&
                      row.bar === null &&
                      (row.spokenLabel === undefined ||
                        typeof row.spokenLabel === "string") &&
                      Array.isArray(row.links) &&
                      row.links.every(
                        (link: unknown) =>
                          isRecord(link) &&
                          typeof link.label === "string" &&
                          isOtaTarget(link.target),
                      ),
                  ))),
          ),
      ),
  );

export const settingsPage = (value: unknown) =>
  shaped<SettingsPage>(
    value,
    (shape) =>
      Array.isArray(shape.preview) &&
      Array.isArray(shape.groups) &&
      shape.groups.every(
        (group) =>
          isRecord(group) &&
          typeof group.title === "string" &&
          Array.isArray(group.items) &&
          group.items.every(
            (item) =>
              isRecord(item) &&
              typeof item.key === "string" &&
              typeof item.label === "string" &&
              (item.kind !== "choice" || Array.isArray(item.options)),
          ),
      ),
  );

function isUser(value: unknown): value is AppUser {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.email === "string" &&
    (value.role === "admin" || value.role === "member")
  );
}

export const pairClaim = (value: unknown) =>
  shaped<PairClaim>(
    value,
    (shape) =>
      typeof shape.token === "string" &&
      typeof shape.check === "string" &&
      /^\d{4}$/.test(shape.check) &&
      shape.status === "pending" &&
      isRecord(shape.user) &&
      typeof shape.user.name === "string",
  );

export const pairStatus = (value: unknown) =>
  shaped<PairStatus>(
    value,
    (shape) =>
      shape.status === "pending" ||
      (shape.status === "active" && isUser(shape.user)),
  );

export const appMe = (value: unknown) =>
  shaped<AppMe>(value, (shape) => isUser(shape.user) && isRecord(shape.device));

export function basemapKeyOf(
  page: SettingsPage | null | undefined,
): string | null {
  const key = page?.basemapKey;
  return typeof key === "string" && /^[A-Za-z0-9._~-]{8,256}$/.test(key)
    ? key
    : null;
}

export const yearPage = (value: unknown) =>
  shaped<YearPage>(
    value,
    (shape) =>
      typeof shape.title === "string" &&
      Array.isArray(shape.years) &&
      shape.years.every((year) => typeof year === "number") &&
      Array.isArray(shape.hero) &&
      Array.isArray(shape.heroBlocks) &&
      Array.isArray(shape.sections),
  );

export const timelinePage = (value: unknown) =>
  shaped<TimelinePage>(
    value,
    (shape) =>
      typeof shape.day === "string" &&
      typeof shape.title === "string" &&
      typeof shape.previous === "string" &&
      (shape.next === null || typeof shape.next === "string") &&
      Array.isArray(shape.stats) &&
      isRecord(shape.strip) &&
      Array.isArray(shape.strip.segments) &&
      isOptionalLegend(shape.strip.legend) &&
      isOptionalLastActive(shape.lastActive) &&
      Array.isArray(shape.rows),
  );

export const reportPage = (value: unknown) =>
  shaped<ReportPage>(
    value,
    (shape) =>
      Array.isArray(shape.presets) &&
      Array.isArray(shape.stats) &&
      (shape.routes === null || Array.isArray(shape.routes)) &&
      Array.isArray(shape.markers) &&
      Array.isArray(shape.sections) &&
      Array.isArray(shape.exports) &&
      shape.exports.every(
        (item) =>
          isRecord(item) &&
          typeof item.label === "string" &&
          typeof item.path === "string" &&
          typeof item.file === "string" &&
          item.path.startsWith("/api/cars/"),
      ),
  );

function validOffer(value: unknown): boolean {
  return (
    value === null ||
    value === undefined ||
    (isRecord(value) &&
      typeof value.label === "string" &&
      Number.isInteger(value.year) &&
      Number.isFinite(value.endsAt))
  );
}

function texts(row: Shape, keys: string[]): boolean {
  return keys.every((k) => typeof row[k] === "string");
}

export const recapPage = (value: unknown) =>
  shaped<RecapPage>(
    value,
    (s) =>
      texts(s, ["title", "subtitle", "collection"]) &&
      typeof s.animate === "boolean" &&
      validVehicle(s.vehicle) &&
      Number.isInteger(s.year) &&
      Number.isFinite(s.endsAt) &&
      (s.empty === null ||
        (typeof s.empty === "string" && s.empty.length > 0)) &&
      Array.isArray(s.chapters) &&
      s.chapters.length <= 24 &&
      s.chapters.length > 0 === (s.empty === null) &&
      s.chapters.every(
        (c) =>
          isRecord(c) &&
          texts(c, ["title", "value", "detail", "label"]) &&
          typeof c.shot === "string" &&
          Object.hasOwn(chapterViews, c.shot) &&
          Array.isArray(c.facts) &&
          c.facts.every((r) => isRecord(r) && texts(r, ["name", "value"])),
      ) &&
      Array.isArray(s.badges) &&
      s.badges.length <= 50 &&
      s.badges.every(
        (b) =>
          isRecord(b) &&
          typeof b.id === "string" &&
          /^[a-z]{1,24}$/.test(b.id) &&
          texts(b, ["name", "value", "rule", "label"]) &&
          (b.earned === null || typeof b.earned === "string"),
      ) &&
      Array.isArray(s.months) &&
      s.months.length <= 12 &&
      s.months.every(
        (m) =>
          isRecord(m) &&
          texts(m, ["name", "distance", "energy", "drives", "label"]),
      ),
  );

function validVehicle(value: unknown): boolean {
  return (
    value === null ||
    (isRecord(value) &&
      validPhoto(value.overview) &&
      validPhoto(value.front) &&
      validPhoto(value.side) &&
      (value.rear === null || validPhoto(value.rear)))
  );
}

function validPhoto(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.frame)) return false;
  const { left, top, width, height } = value.frame;
  return (
    typeof value.url === "string" &&
    /^https:\/\/static-assets\.tesla\.com\/(configurator|v1)\/compositor\/?\?/.test(
      value.url,
    ) &&
    typeof left === "number" &&
    left >= 0 &&
    typeof top === "number" &&
    top >= 0 &&
    typeof width === "number" &&
    width >= 0.1 &&
    width + left <= 1 &&
    typeof height === "number" &&
    height >= 0.1 &&
    height + top <= 1
  );
}

function validCard(card: unknown): boolean {
  return (
    isRecord(card) &&
    typeof card.title === "string" &&
    typeof card.warning === "boolean" &&
    Array.isArray(card.notes) &&
    card.notes.every((note) => typeof note === "string") &&
    Array.isArray(card.metrics) &&
    card.metrics.every(
      (row) =>
        isRecord(row) &&
        typeof row.label === "string" &&
        typeof row.value === "string" &&
        (row.detail === null || typeof row.detail === "string"),
    )
  );
}

export function briefingPage(value: unknown) {
  return shaped<BriefingPage>(value, (shape) => {
    const { controls, period, previous, next } = shape;
    return (
      typeof shape.title === "string" &&
      typeof shape.dates === "string" &&
      typeof shape.shareDates === "string" &&
      Array.isArray(shape.days) &&
      shape.days.length <= 31 &&
      shape.days.every(
        (row) =>
          isRecord(row) &&
          typeof row.day === "string" &&
          dayPattern.test(row.day) &&
          typeof row.label === "string" &&
          typeof row.distance === "string" &&
          typeof row.spokenLabel === "string" &&
          typeof row.share === "number" &&
          row.share >= 0 &&
          row.share <= 1,
      ) &&
      (period === "day" || period === "week" || period === "month") &&
      [previous, next].every(
        (day) =>
          day === null || (typeof day === "string" && dayPattern.test(day)),
      ) &&
      isRecord(controls) &&
      [
        "day",
        "week",
        "month",
        "back",
        "forward",
        "latest",
        "breakdown",
        "reserve",
        "share",
      ].every((key) => typeof controls[key] === "string") &&
      validCard(shape.report) &&
      (shape.forecast === null || validCard(shape.forecast)) &&
      (shape.parking === null || validCard(shape.parking))
    );
  });
}

export function commutePage(value: unknown) {
  const id = (n: unknown) =>
    typeof n === "number" && Number.isSafeInteger(n) && n > 0;
  const choice = (r: unknown) =>
    isRecord(r) && id(r.id) && typeof r.title === "string";
  return shaped<CommutePage>(
    value,
    ({
      settings,
      weekdays,
      updated,
      routes,
      sections,
      drives,
      sampleNote,
      comparison,
    }) =>
      (sampleNote === undefined || typeof sampleNote === "string") &&
      (settings === null ||
        (isRecord(settings) &&
          id(settings.driveId) &&
          Array.isArray(settings.days) &&
          settings.days.length > 0 &&
          settings.days.length <= 7 &&
          settings.days.every((d) => Number.isInteger(d) && d >= 0 && d < 7) &&
          (settings.reserve === 0 ||
            settings.reserve === 10 ||
            settings.reserve === 20) &&
          Array.isArray(settings.variants) &&
          settings.variants.length <= 100 &&
          settings.variants.every(
            (v) =>
              isRecord(v) && id(v.id) && (v.route === "A" || v.route === "B"),
          ))) &&
      Array.isArray(weekdays) &&
      weekdays.length === 7 &&
      weekdays.every((d) => typeof d === "string") &&
      typeof updated === "string" &&
      Array.isArray(routes) &&
      routes.every(choice) &&
      Array.isArray(drives) &&
      drives.length <= 100 &&
      drives.every((d) => choice(d) && typeof d.label === "string") &&
      Array.isArray(sections) &&
      (comparison === undefined ||
        (isRecord(comparison) &&
          isCommuteWindow(comparison.days) &&
          typeof comparison.label === "string" &&
          typeof comparison.primaryCount === "number" &&
          Number.isInteger(comparison.primaryCount) &&
          comparison.primaryCount >= (sections.length ? 1 : 0) &&
          comparison.primaryCount <= sections.length)) &&
      sections.every(
        (s) =>
          isRecord(s) &&
          (s.kind === undefined || s.kind === "roundTrips") &&
          typeof s.title === "string" &&
          typeof s.note === "string" &&
          Array.isArray(s.rows) &&
          s.rows.every(
            (r) =>
              isRecord(r) &&
              typeof r.title === "string" &&
              typeof r.value === "string" &&
              typeof r.detail === "string" &&
              typeof r.label === "string",
          ),
      ),
  );
}

const knownAlertKinds = new Set([
  "parking",
  "commute",
  "charging",
  "connection",
]);
const knownAlertStates = new Set([
  "pending",
  "attempting",
  "sent",
  "failed",
  "covered",
  "recovered",
  "cooldown",
]);
const alertId = (value: unknown) =>
  typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const alertTime = (value: unknown) =>
  value === null ||
  (typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value));
const alertStamp = (value: unknown) =>
  typeof value === "string" && Number.isFinite(Date.parse(value));
function alertEvent(value: unknown) {
  return (
    isRecord(value) &&
    typeof value.key === "string" &&
    typeof value.kind === "string" &&
    knownAlertKinds.has(value.kind) &&
    alertStamp(value.occurredAt) &&
    alertStamp(value.detectedAt) &&
    typeof value.detail === "string" &&
    (value.day === null ||
      (typeof value.day === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(value.day))) &&
    (value.driveId === null ||
      (typeof value.driveId === "number" &&
        Number.isSafeInteger(value.driveId) &&
        value.driveId > 0))
  );
}
function alertRule(value: unknown) {
  return (
    isRecord(value) &&
    alertId(value.id) &&
    typeof value.carId === "number" &&
    Number.isSafeInteger(value.carId) &&
    value.carId > 0 &&
    typeof value.kind === "string" &&
    knownAlertKinds.has(value.kind) &&
    typeof value.enabled === "boolean" &&
    (value.enabledAt === null || alertStamp(value.enabledAt)) &&
    Array.isArray(value.deviceIds) &&
    value.deviceIds.every(alertId) &&
    alertTime(value.quietStart) &&
    alertTime(value.quietEnd) &&
    (value.parkingMode === "historical" || value.parkingMode === "threshold") &&
    Number.isInteger(value.cooldownMinutes) &&
    Number.isFinite(value.parkingHours) &&
    Number.isFinite(value.parkingLoss)
  );
}
function validAlertZone(zone: unknown) {
  if (typeof zone !== "string" || !zone) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
export const customAlertsPage = (value: unknown) =>
  shaped<CustomAlertsPage>(
    value,
    (s) =>
      typeof s.available === "boolean" &&
      (s.reason === null || s.reason === "demo" || s.reason === "mqtt") &&
      validAlertZone(s.timeZone) &&
      Array.isArray(s.rules) &&
      s.rules.every(alertRule) &&
      Array.isArray(s.devices) &&
      s.devices.every(
        (d) =>
          isRecord(d) &&
          alertId(d.id) &&
          typeof d.name === "string" &&
          typeof d.registered === "boolean",
      ) &&
      Array.isArray(s.history) &&
      s.history.every(
        (e) =>
          alertEvent(e) &&
          alertId(e.ruleId) &&
          alertId(e.deviceId) &&
          knownAlertStates.has(e.status),
      ),
  );

export const customAlertPreview = (value: unknown) =>
  shaped<CustomAlertPreview>(
    value,
    (s) =>
      Array.isArray(s.events) &&
      s.events.every(alertEvent) &&
      Number.isSafeInteger(s.notifications) &&
      Number.isSafeInteger(s.sampleCount) &&
      typeof s.insufficient === "boolean",
  );
