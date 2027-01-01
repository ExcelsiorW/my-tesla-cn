import { appTranslator } from "../app/locale";
import type { PushDevice, PushMessage } from "../push/devices";
import type { EngineHistory } from "./engine";

export function alertMessage(
  item: EngineHistory,
  device: PushDevice,
  timeZone: string,
): PushMessage {
  const t = appTranslator(device.language ?? "en");
  const title = {
    parking: "Parked drain alert",
    commute: "Commute energy alert",
    charging: "Charging stopped early",
    connection: "Live data disconnected",
  }[item.kind];
  const body = {
    parking: "Parked drain exceeded your rule: {0}.",
    commute: "Recent commutes exceeded the usual energy use: {0}.",
    charging: "Charging stopped below the target: {0}.",
    connection:
      "The server has been disconnected from MQTT for at least 15 minutes.",
  }[item.kind];
  const format = (stamp: string) =>
    new Intl.DateTimeFormat(device.language ?? "en", {
      timeZone,
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(stamp));
  const detail = t(body, item.detail);
  const times = t(
    "Occurred {0} · detected {1}",
    format(item.occurredAt),
    format(item.detectedAt),
  );
  return {
    to: device.token,
    title: t(title),
    body: `${detail} ${times}`,
    data: {
      event: "custom",
      carId: item.carId,
      url: item.driveId
        ? "/drives/record"
        : item.day
          ? "/drives/timeline"
          : item.kind === "charging"
            ? "/charging"
            : "/",
      ...(item.day ? { day: item.day } : {}),
      ...(item.driveId ? { driveId: item.driveId } : {}),
    },
    sound: "default",
    priority: "high",
    channelId: "custom",
  };
}
