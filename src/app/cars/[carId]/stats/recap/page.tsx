import { getT, getWebFormatter } from "@/lib/web-locale";
import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { PageTransition } from "@/components/page-transition";
import { Recap } from "@/components/recap";
import { requireCar } from "@/lib/car-route";
import { carPath } from "@/lib/car-slug";
import { loadRecap } from "@/lib/recap-data";

export const instant = false;
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("Year recap") };
}

export default async function RecapScreen({
  params,
}: PageProps<"/cars/[carId]/stats/recap">) {
  const t = await getT();

  const [car, f] = await Promise.all([requireCar(params), getWebFormatter()]);
  const page = await loadRecap(car, f, new Date());
  return (
    <PageTransition>
      <div className="mx-auto max-w-5xl pt-5 md:pt-10">
        <BackLink href={carPath(car, "")} label={t("Overview")} />
        {page ? (
          <Recap
            home={carPath(car)}
            key={`${car.id}-${page.year}`}
            page={page}
          />
        ) : (
          <h1 className="mt-8 text-2xl font-medium">
            {t("Your recap opens in December.")}
          </h1>
        )}
      </div>
    </PageTransition>
  );
}
