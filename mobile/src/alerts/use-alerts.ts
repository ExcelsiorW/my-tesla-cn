import type { PushEvent } from "@contract";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { useEffect, useRef } from "react";
import { request } from "@/api/client";
import { pushCatalog } from "@/api/responses";
import type { Connection } from "@/connection/server";
import { useCar } from "@/car/car-provider";
import { connectionIsActive } from "@/connection/active";
import { alertRoute } from "./route";
import { useConnection } from "@/connection/connection-provider";
import { keychainKeys } from "@/connection/install";
import { useLanguage } from "@/i18n/provider";
import { appTranslate, type AppLanguage } from "@/i18n/language";
import { createChannels, pushToken, PushSetupError } from "./push-token";
import { serialQueue } from "./serial";

const choicesKey = ["alert-events"];

async function readChoices(): Promise<string[]> {
  try {
    const stored: unknown = JSON.parse(
      (await SecureStore.getItemAsync(keychainKeys.alerts)) ?? "[]",
    );
    return Array.isArray(stored)
      ? stored.filter((id) => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

async function registerDevice(
  connection: Connection,
  events: readonly PushEvent[],
  chosen: string[],
  ask: boolean,
  language: AppLanguage,
  custom: boolean,
): Promise<void> {
  const asking = ask && (chosen.length > 0 || custom);
  await createChannels(
    events.filter((event) => chosen.includes(event.id)),
    custom,
    language,
  );
  const token = await pushToken(asking);
  if (!token) {
    if (!asking) {
      const previous = await SecureStore.getItemAsync(keychainKeys.alertToken);
      if (previous) {
        await request(connection, "/api/push", {
          method: "DELETE",
          body: { token: previous },
        });
        await SecureStore.deleteItemAsync(keychainKeys.alertToken);
      }
      return;
    }
    throw new PushSetupError(
      appTranslate(
        language,
        "Allow notifications for My Tesla in the phone settings.",
      ),
    );
  }
  if (!chosen.length && !custom) {
    await request(connection, "/api/push", {
      method: "DELETE",
      body: { token },
    });
    await SecureStore.deleteItemAsync(keychainKeys.alertToken);
    return;
  }
  await request(connection, "/api/push", {
    method: "PUT",
    body: { token, events: chosen, language, custom },
    language,
  });
  await SecureStore.setItemAsync(keychainKeys.alertToken, token);
}

const queueRegistration = serialQueue();
const retiredConnections = new WeakSet<Connection>();

export function useAlertChoices(events: readonly PushEvent[]) {
  const connection = useConnection();
  const queryClient = useQueryClient();
  const { language } = useLanguage();
  const choices = useQuery({ queryKey: choicesKey, queryFn: readChoices });
  const custom = useQuery({
    queryKey: ["custom-alert-registration", connection.url],
    queryFn: async () =>
      (await SecureStore.getItemAsync(keychainKeys.customAlerts)) === "true",
  });
  const update = useMutation({
    mutationFn: async (chosen: string[]) => {
      await queueRegistration(async () => {
        if (retiredConnections.has(connection)) return;
        await registerDevice(
          connection,
          events,
          chosen,
          true,
          language,
          (await SecureStore.getItemAsync(keychainKeys.customAlerts)) ===
            "true",
        );
        await SecureStore.setItemAsync(
          keychainKeys.alerts,
          JSON.stringify(chosen),
        );
      });
      return chosen;
    },
    onSuccess: (chosen) => queryClient.setQueryData(choicesKey, chosen),
  });
  const test = useMutation({
    mutationFn: async () => {
      const token = await pushToken(false);
      if (!token)
        throw new PushSetupError(
          appTranslate(language, "Turn on an alert first."),
        );
      await request(connection, "/api/push", {
        method: "POST",
        body: { token },
      });
    },
  });
  const updateCustom = useMutation({
    mutationFn: async (enabled: boolean) => {
      await queueRegistration(async () => {
        if (retiredConnections.has(connection)) return;
        await registerDevice(
          connection,
          events,
          await readChoices(),
          enabled,
          language,
          enabled,
        );
        await SecureStore.setItemAsync(
          keychainKeys.customAlerts,
          String(enabled),
        );
      });
      return enabled;
    },
    onSuccess: (enabled) =>
      queryClient.setQueryData(
        ["custom-alert-registration", connection.url],
        enabled,
      ),
  });
  return {
    chosen: choices.data ?? [],
    update,
    test,
    custom: custom.data ?? false,
    updateCustom,
  };
}

export async function unregisterAlerts(connection: Connection): Promise<void> {
  retiredConnections.add(connection);
  await queueRegistration(async () => {
    await SecureStore.deleteItemAsync(keychainKeys.alerts).catch(() => null);
    await SecureStore.deleteItemAsync(keychainKeys.customAlerts).catch(
      () => null,
    );
    const token =
      (await pushToken(false).catch(() => null)) ??
      (await SecureStore.getItemAsync(keychainKeys.alertToken).catch(
        () => null,
      ));
    await SecureStore.deleteItemAsync(keychainKeys.alertToken).catch(
      () => null,
    );
    if (token) {
      await request(connection, "/api/push", {
        method: "DELETE",
        body: { token },
      }).catch(() => null);
    }
  });
}

export async function forgetAlertChoices(): Promise<void> {
  await queueRegistration(async () => {
    await SecureStore.deleteItemAsync(keychainKeys.alerts);
    await SecureStore.deleteItemAsync(keychainKeys.customAlerts);
    await SecureStore.deleteItemAsync(keychainKeys.alertToken);
  });
}

export function useAlertRefresh(): void {
  const connection = useConnection();
  const { language } = useLanguage();
  useEffect(() => {
    let stopped = false;
    void queueRegistration(async () => {
      if (stopped || retiredConnections.has(connection)) return;
      const chosen = await readChoices();
      const custom =
        (await SecureStore.getItemAsync(keychainKeys.customAlerts)) === "true";
      if (
        stopped ||
        retiredConnections.has(connection) ||
        (!chosen.length && !custom)
      )
        return;
      const catalog = pushCatalog(
        await request(connection, "/api/push", { language }),
      );
      if (stopped || retiredConnections.has(connection) || !catalog?.enabled)
        return;
      const known = chosen.filter((id) =>
        catalog.events.some((event) => event.id === id),
      );
      await registerDevice(
        connection,
        catalog.events,
        known,
        false,
        language,
        custom,
      );
    }).catch(() => null);
    return () => {
      stopped = true;
    };
  }, [connection, language]);
}

export function useAlertRouting(): void {
  const router = useRouter();
  const { choose, cars } = useCar();
  const connection = useConnection();
  const handled = useRef<string | null>(null);
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const notification = response?.notification.request;
    if (!notification || handled.current === notification.identifier) return;
    handled.current = notification.identifier;
    Notifications.clearLastNotificationResponse();
    const { carId, url, day, driveId, event } = notification.content.data ?? {};
    const route = alertRoute(url, day, driveId);
    if (!route || !connection.token) return;
    if (
      event !== "test" &&
      (typeof carId !== "number" || !cars.some((car) => car.id === carId))
    )
      return;
    void request(connection, "/api/app/me")
      .then(() => {
        if (!connectionIsActive(connection)) return;
        if (typeof carId === "number" && cars.some((car) => car.id === carId))
          choose(carId);
        router.navigate(route);
      })
      .catch(() => undefined);
  }, [response, router, choose, cars, connection]);
}
