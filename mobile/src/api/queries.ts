import type {
  CustomAlertRule,
  CommuteSettings,
  BriefingPeriod,
  PeriodId,
  SettingItem,
  SettingsPage,
} from "@contract";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import { Storage } from "expo-sqlite/kv-store";
import { useConnection } from "@/connection/connection-provider";
import { useLanguage } from "@/i18n/provider";
import { appTranslate } from "@/i18n/language";
import type { Connection } from "@/connection/server";
import { connectionIsActive } from "@/connection/active";
import { ApiError, request } from "./client";
import {
  allStoredAnswerKeys,
  appQueryKey,
  attemptStorage,
  canKeepPrevious,
  staleSettingsKeys,
  storedAnswerKey,
  type StoredAnswer,
} from "./query-keys";
import {
  briefingPage,
  customAlertsPage,
  customAlertPreview,
  commutePage,
  carList,
  chargeDetail,
  chargeList,
  driveDetail,
  driveList,
  insightPage,
  overviewPage,
  otaReportPage,
  appMe,
  pushCatalog,
  recapPage,
  reportPage,
  settingsPage,
  timelinePage,
  tripDetail,
  yearPage,
} from "./responses";

const liveRefreshMs = 30_000;

export type InsightKind = "battery" | "stats" | "places" | "charging";

type AppQuery<T> = {
  key: unknown[];
  path: string;
  read: (value: unknown) => T | null;
  enabled?: boolean;
  refetchInterval?: number;
  timeoutMs?: number;
  keepPrevious?: boolean;
  stored?: StoredAnswer;
};

export function forgetStored(connection: Connection): void {
  for (const key of allStoredAnswerKeys(connection.url)) {
    Storage.removeItemSync(key);
  }
}

function readStored<T>(
  key: string,
  read: (value: unknown) => T | null,
): T | undefined {
  try {
    const stored = Storage.getItemSync(key);
    return (stored ? read(JSON.parse(stored)) : null) ?? undefined;
  } catch {
    return undefined;
  }
}

function useAppQuery<T>(query: AppQuery<T>) {
  const connection = useConnection();
  const focused = useIsFocused();
  const { language } = useLanguage();
  const key = appQueryKey(connection.url, query.key, language);
  const stored = query.stored
    ? storedAnswerKey(connection.url, query.stored, language)
    : undefined;
  return useQuery({
    queryKey: key,
    queryFn: async ({ signal }) => {
      const value = query.read(
        await request(connection, query.path, {
          timeoutMs: query.timeoutMs,
          language,
          signal,
        }),
      );
      if (value === null) {
        throw new ApiError(
          appTranslate(language, "The server is not a My Tesla server."),
        );
      }
      if (stored && !signal.aborted && connectionIsActive(connection))
        attemptStorage(() =>
          Storage.setItemSync(stored, JSON.stringify(value)),
        );
      return value;
    },
    initialData: stored ? () => readStored(stored, query.read) : undefined,
    initialDataUpdatedAt: 0,
    enabled: query.enabled ?? true,
    subscribed: focused,
    refetchInterval: query.refetchInterval,
    placeholderData: query.keepPrevious
      ? (previous, previousQuery) =>
          canKeepPrevious(previousQuery?.queryKey, key) ? previous : undefined
      : undefined,
  });
}

export function useCars() {
  return useAppQuery({
    key: ["cars"],
    path: "/api/cars.json",
    read: carList,
    stored: "cars",
  });
}

export function useMe() {
  const connection = useConnection();
  return useAppQuery({
    key: ["me"],
    path: "/api/app/me",
    read: appMe,
    enabled: connection.token !== null,
  });
}

export async function signOutPhone(connection: Connection): Promise<void> {
  if (!connection.token) return;
  await request(connection, "/api/app/me", { method: "DELETE" }).catch(
    () => null,
  );
}

export function usePushCatalog() {
  return useAppQuery({ key: ["push"], path: "/api/push", read: pushCatalog });
}

export function useOverview(carId: number) {
  return useAppQuery({
    key: ["overview", carId],
    path: `/api/app/cars/${carId}/overview`,
    read: overviewPage,
    refetchInterval: liveRefreshMs,
  });
}

export function useDrives(carId: number) {
  return useAppQuery({
    key: ["drives", carId],
    path: `/api/app/cars/${carId}/drives`,
    read: driveList,
  });
}

export function useTimeline(carId: number, day: string | null) {
  return useAppQuery({
    key: ["timeline", carId, day],
    path: `/api/app/cars/${carId}/timeline${day ? `?day=${day}` : ""}`,
    read: timelinePage,
    keepPrevious: true,
  });
}

export function useReport(
  carId: number,
  range: { from: string; to: string } | null,
) {
  return useAppQuery({
    key: ["report", carId, range?.from, range?.to],
    path: `/api/app/cars/${carId}/report${range ? `?from=${range.from}&to=${range.to}` : ""}`,
    read: reportPage,
    keepPrevious: true,
  });
}

export function useRecap(carId: number) {
  return useAppQuery({
    key: ["recap", carId],
    path: `/api/app/cars/${carId}/recap`,
    read: recapPage,
    timeoutMs: 30000,
  });
}

export function useYear(carId: number, year: number | null) {
  return useAppQuery({
    key: ["year", carId, year],
    path: `/api/app/cars/${carId}/year${year === null ? "" : `?year=${year}`}`,
    read: yearPage,
    keepPrevious: true,
  });
}

export function useDrive(carId: number, driveId: string) {
  return useAppQuery({
    key: ["drive", carId, driveId],
    path: `/api/app/cars/${carId}/drives/${driveId}`,
    read: driveDetail,
  });
}

export function useTrip(carId: number, tripId: string) {
  return useAppQuery({
    key: ["trip", carId, tripId],
    path: `/api/app/cars/${carId}/trips/${tripId}`,
    read: tripDetail,
  });
}

export function useCharges(carId: number) {
  return useAppQuery({
    key: ["charges", carId],
    path: `/api/app/cars/${carId}/charges`,
    read: chargeList,
  });
}

export function useCharge(carId: number, chargeId: string) {
  return useAppQuery({
    key: ["charge", carId, chargeId],
    path: `/api/app/cars/${carId}/charges/${chargeId}`,
    read: chargeDetail,
    refetchInterval: liveRefreshMs,
  });
}

export function useInsight(
  carId: number,
  kind: InsightKind,
  period: PeriodId | null,
) {
  return useAppQuery({
    key: ["insight", carId, kind, period],
    path: `/api/app/cars/${carId}/${kind}${period ? `?period=${period}` : ""}`,
    read: insightPage,
    keepPrevious: true,
  });
}

export function useOtaReport(
  carId: number,
  updateId: number,
  days: 7 | 14 | 30,
) {
  return useAppQuery({
    key: ["ota", carId, updateId, days],
    path: `/api/app/cars/${carId}/updates/${updateId}?days=${days}`,
    read: otaReportPage,
    keepPrevious: true,
  });
}

const settingsMutation = ["settings"];

export function useSettings() {
  return useAppQuery({
    key: ["settings"],
    path: "/api/app/settings",
    read: settingsPage,
    stored: "settings",
  });
}

export type SettingChange = { key: string; value: string | boolean };

function withValue(item: SettingItem, change: SettingChange): SettingItem {
  if (item.key !== change.key) return item;
  if (item.kind === "choice" && typeof change.value === "string") {
    return { ...item, value: change.value };
  }
  if (item.kind === "switch" && typeof change.value === "boolean") {
    return { ...item, value: change.value };
  }
  return item;
}

export function useSettingsBusy(): boolean {
  return useIsMutating({ mutationKey: settingsMutation }) > 0;
}

export function useSettingChange() {
  const connection = useConnection();
  const queryClient = useQueryClient();
  const { language } = useLanguage();
  const key = appQueryKey(connection.url, ["settings"], language);
  return useMutation({
    mutationKey: settingsMutation,
    mutationFn: async (change: SettingChange) => {
      const page = settingsPage(
        await request(connection, "/api/app/settings", {
          method: "PUT",
          body: change,
          language,
        }),
      );
      if (!page)
        throw new ApiError(
          appTranslate(language, "The server is not a My Tesla server."),
        );
      return page;
    },
    onMutate: async (change) => {
      await queryClient.cancelQueries({
        queryKey: [connection.url, "settings"],
      });
      const previous = queryClient.getQueryData<SettingsPage>(key);
      if (previous && connectionIsActive(connection)) {
        queryClient.setQueryData<SettingsPage>(key, {
          ...previous,
          groups: previous.groups.map((group) => ({
            ...group,
            items: group.items.map((item) => withValue(item, change)),
          })),
        });
      }
      return { previous, key, language, server: connection.url };
    },
    onError: (_error, _change, context) => {
      if (context?.previous && connectionIsActive(connection))
        queryClient.setQueryData(context.key, context.previous);
    },
    onSuccess: (page, _change, context) => {
      if (!connectionIsActive(connection)) return;
      const savedLanguage = context?.language ?? language;
      const savedServer = context?.server ?? connection.url;
      queryClient.setQueryData(context?.key ?? key, page);
      for (const stale of staleSettingsKeys(savedServer, savedLanguage)) {
        attemptStorage(() => Storage.removeItemSync(stale));
      }
      attemptStorage(() =>
        Storage.setItemSync(
          storedAnswerKey(savedServer, "settings", savedLanguage),
          JSON.stringify(page),
        ),
      );
      const affected = {
        queryKey: [savedServer],
        predicate: (query: { queryKey: readonly unknown[] }) =>
          query.queryKey[1] !== "cars" &&
          (query.queryKey[1] !== "settings" ||
            query.queryKey.at(-1) !== savedLanguage),
      };
      queryClient.removeQueries({ ...affected, type: "inactive" });
      return queryClient.invalidateQueries(affected);
    },
  });
}

export function useBriefing(
  carId: number,
  period: BriefingPeriod,
  day: string | null,
  reserve: string,
) {
  const query = new URLSearchParams({ period, reserve });
  if (day) query.set("day", day);
  return useAppQuery({
    key: ["briefing", carId, period, day, reserve],
    path: `/api/app/cars/${carId}/briefing?${query}`,
    read: briefingPage,
    keepPrevious: true,
  });
}

export function useCommute(carId: number, period: string, days: number) {
  return useAppQuery({
    key: ["commute", carId, period, days],
    path: `/api/app/cars/${carId}/commute?period=${encodeURIComponent(period)}&days=${days}`,
    read: commutePage,
  });
}

export function useCommuteChange(carId: number) {
  const connection = useConnection();
  const client = useQueryClient();
  const { language } = useLanguage();
  return useMutation({
    mutationFn: async (settings: CommuteSettings | null) => {
      const result = await request(
        connection,
        `/api/app/cars/${carId}/commute`,
        { method: "PUT", body: settings, language },
      );
      if (
        !result ||
        typeof result !== "object" ||
        !("ok" in result) ||
        result.ok !== true
      )
        throw new ApiError(
          appTranslate(language, "Could not save the commute. Try again."),
        );
    },
    onSuccess: async () => {
      if (connectionIsActive(connection))
        await client.invalidateQueries({
          queryKey: [connection.url, "commute", carId],
        });
    },
  });
}

export function useCustomAlerts(carId: number) {
  return useAppQuery({
    key: ["custom-alerts", carId],
    path: `/api/app/cars/${carId}/alerts`,
    read: customAlertsPage,
  });
}

type AlertAction =
  | { action: "save" | "preview"; rule: CustomAlertRule }
  | { action: "delete"; id: string };

export function useAlertAction(carId: number) {
  const connection = useConnection();
  const client = useQueryClient();
  const { language } = useLanguage();
  return useMutation({
    mutationFn: async (action: AlertAction) => {
      const deleting = action.action === "delete";
      const result = await request(
        connection,
        `/api/app/cars/${carId}/alerts`,
        {
          method: deleting ? "DELETE" : "POST",
          body: deleting ? { id: action.id } : action,
          language,
        },
      );
      const data =
        action.action === "preview"
          ? customAlertPreview(result)
          : customAlertsPage(result);
      if (!data)
        throw new ApiError(
          appTranslate(language, "The server is not a My Tesla server."),
        );
      return data;
    },
    onSuccess: async (data) => {
      if (!connectionIsActive(connection) || !("rules" in data)) return;
      const key = ["custom-alerts", carId];
      client.setQueryData(appQueryKey(connection.url, key, language), data);
      await client.invalidateQueries({ queryKey: [connection.url, ...key] });
    },
  });
}
