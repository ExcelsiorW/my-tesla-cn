import { useState } from "react";
import { defaultCommuteWindow } from "../../../../../shared/commute-window";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCommute } from "@/api/queries";
import { useCar } from "@/car/car-provider";
import { QueryView } from "@/components/query-view";
import { Screen } from "@/components/screen";
import { useRefresh } from "@/hooks/use-refresh";
import { useT } from "@/i18n/provider";
import { CommuteReport } from "@/screens/commute-report";

export default function CommuteScreen() {
  const t = useT();
  const { car } = useCar();
  const { period } = useLocalSearchParams<{ period?: string }>();
  const [days, setDays] = useState(defaultCommuteWindow);
  const query = useCommute(
    car.id,
    typeof period === "string" ? period : "",
    days,
  );
  const refresh = useRefresh(query);
  return (
    <Screen refreshing={refresh.refreshing} onRefresh={refresh.onRefresh}>
      <Stack.Screen options={{ title: t("Commute analysis") }} />
      <QueryView query={query}>
        {(page) => (
          <CommuteReport
            key={JSON.stringify([car.id, days, page.settings])}
            setDays={setDays}
            carId={car.id}
            page={page}
          />
        )}
      </QueryView>
    </Screen>
  );
}
