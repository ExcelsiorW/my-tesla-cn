import { useT } from "@/i18n/provider";
import { Stack } from "expo-router";
import { overviewHeaderShown, useStackOptions } from "@/navigation/header";

export const unstable_settings = { anchor: "index" };

export default function OverviewLayout() {
  const t = useT();
  return (
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen
        name="index"
        options={{ title: t("Overview"), headerShown: overviewHeaderShown }}
      />
      <Stack.Screen
        name="recap"
        options={{
          presentation: "fullScreenModal",
          headerShown: false,
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="briefing" options={{ title: t("Driving reports") }} />
      <Stack.Screen name="status" options={{ title: t("Status") }} />
      <Stack.Screen name="location" options={{ title: t("Location") }} />
    </Stack>
  );
}
