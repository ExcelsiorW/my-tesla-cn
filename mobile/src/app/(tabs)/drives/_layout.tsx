import { useT } from "@/i18n/provider";
import { Stack } from "expo-router";
import { useStackOptions } from "@/navigation/header";

export const unstable_settings = { anchor: "index" };

export default function DrivesLayout() {
  const t = useT();
  return (
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen
        name="index"
        options={{ title: t("Drives"), headerLargeTitleEnabled: true }}
      />
      <Stack.Screen
        name="timeline"
        options={{ title: t("Timeline"), fullScreenGestureEnabled: false }}
      />
    </Stack>
  );
}
