import { Text } from "@/components/text";
import { Stack } from "expo-router";
import { useCustomAlerts } from "@/api/queries";
import { useCar } from "@/car/car-provider";
import { Screen } from "@/components/screen";
import { QueryView } from "@/components/query-view";
import { Panel } from "@/components/panel";
import { ListRow } from "@/components/list-row";
import { useRefresh } from "@/hooks/use-refresh";
import { useT } from "@/i18n/provider";
import { CustomAlerts } from "@/screens/custom-alerts";

export default function AlertSettings() {
  const t = useT();
  const { cars, car, choose } = useCar();
  const query = useCustomAlerts(car.id);
  const refresh = useRefresh(query);
  return (
    <Screen refreshing={refresh.refreshing} onRefresh={refresh.onRefresh}>
      <Stack.Screen options={{ title: t("Custom alerts") }} />
      <Panel title={t("Vehicle")}>
        {cars.map((c) => (
          <ListRow
            key={c.id}
            label={c.name}
            title={c.name}
            selected={car.id === c.id}
            end={c.id === car.id ? <Text>✓</Text> : null}
            onPress={() => choose(c.id)}
          />
        ))}
      </Panel>
      <QueryView query={query}>
        {(page) => <CustomAlerts page={page} carId={car.id} key={car.id} />}
      </QueryView>
    </Screen>
  );
}
