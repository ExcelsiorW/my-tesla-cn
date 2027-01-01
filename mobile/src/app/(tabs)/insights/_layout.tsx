import { useT } from "@/i18n/provider";
import { Stack } from "expo-router";
import { useStackOptions } from "@/navigation/header";

export const unstable_settings = { anchor: "index" };

export default function InsightsLayout() {
  const t = useT();
  return (
    <Stack screenOptions={useStackOptions()}>
      <Stack.Screen
        name="index"
        options={{ title: t("Insights"), headerLargeTitleEnabled: true }}
      />
    </Stack>
  );
}
