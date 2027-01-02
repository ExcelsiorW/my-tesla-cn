import { getT, getWebFormatter } from "@/lib/web-locale";
import Link from "next/link";
import { ActivityIsland } from "@/components/activity-island";
import { BasemapKeyProvider } from "@/components/basemap-key";
import { CanonicalCarPath } from "@/components/canonical-car-path";
import { CarSwitcher } from "@/components/car-switcher";
import { DemoBanner } from "@/components/demo-banner";
import { LiveStreamProvider } from "@/components/live-stream-context";
import { MotionPreference } from "@/components/motion-preference";
import {
  HeaderMark,
  NavigationPendingProvider,
} from "@/components/navigation-pending";
import { TabBar, TabNav } from "@/components/tab-nav";
import { currentSession } from "@/lib/auth/session";
import { basemapKey } from "@/lib/basemap";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { isDemoMode } from "@/lib/demo/mode";
import { rawIslandActivity } from "@/lib/live/island";
import { getLive } from "@/lib/live/live";
import { tabKeys } from "@/lib/preferences";
import { listCars } from "@/lib/queries";
import type { TabId } from "@/lib/vehicle";
import { getPreferences } from "@/lib/viewer";
import { webVariant } from "@/lib/web-variant";

export default async function CarLayout({
  children,
  params,
}: LayoutProps<"/cars/[carId]">) {
  const t = await getT();

  const [car, preferences, signedIn, f] = await Promise.all([
    requireCar(params),
    getPreferences(),
    currentSession(),
    getWebFormatter(),
  ]);
  const cars = await listCars();
  const live = preferences.overview.live ? await getLive(car.id) : null;
  const renderedAt = new Date().getTime();
  const activity = live?.connected ? rawIslandActivity(live.view) : null;
  const visible: TabId[] = [
    "overview",
    ...tabKeys.filter((tab) => preferences.tabs[tab.id]).map((tab) => tab.id),
    "settings",
  ];
  const options = cars.map((option) => ({
    id: option.id,
    name: option.name,
    variant: webVariant(option, f),
    path: carPath(option),
  }));

  return (
    <BasemapKeyProvider
      value={preferences.maps === "show" ? basemapKey(process.env) : null}
    >
      <MotionPreference reduced={preferences.motion === "reduced"}>
        <LiveStreamProvider>
          <NavigationPendingProvider>
            <CanonicalCarPath slug={car.slug} />
            {isDemoMode() && <DemoBanner />}
            <header
              style={{ viewTransitionName: "site-header" }}
              className="sticky top-0 z-50 bg-background/75 backdrop-blur-xl"
            >
              <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5">
                <div className="flex min-w-0 items-center gap-2">
                  <Link
                    href={carPath(car)}
                    className="grid size-9 place-items-center rounded transition-tesla hover:bg-accent"
                  >
                    <HeaderMark />
                  </Link>
                  <CarSwitcher cars={options} currentId={car.id} />
                </div>
                <TabNav basePath={carPath(car)} visible={visible} />
                <div className="flex justify-end lg:w-32">
                  {signedIn && (
                    <Link
                      href="/account"
                      aria-label={t("Account of {0}", signedIn.user.name)}
                      className="grid size-9 place-items-center rounded-full bg-card text-sm font-medium transition-tesla hover:bg-accent"
                    >
                      {signedIn.user.name.trim().charAt(0).toUpperCase() || "?"}
                    </Link>
                  )}
                </div>
              </div>
              <ActivityIsland
                key={`${car.id}:${renderedAt}`}
                carId={car.id}
                initialActivity={activity}
                distance={preferences.distance}
                numberStyle={preferences.numberStyle}
                liveEnabled={Boolean(live)}
                refreshMs={
                  preferences.refresh === "off"
                    ? null
                    : Number(preferences.refresh) * 1000
                }
                href={carPath(car)}
                renderedAt={renderedAt}
              />
            </header>
            <main className="mx-auto w-full max-w-5xl px-5 pb-32 md:pb-20">
              {children}
            </main>
            <TabBar basePath={carPath(car)} visible={visible} />
          </NavigationPendingProvider>
        </LiveStreamProvider>
      </MotionPreference>
    </BasemapKeyProvider>
  );
}
