import { getT } from "@/lib/web-locale";
import Link from "next/link";
import { EmptyState } from "@/components/empty-state";

export default async function NotFound() {
  const t = await getT();

  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-5">
      <div className="w-full">
        <EmptyState title={t("Page not found")}>
          {t("My Tesla has no car or page at this address.")}
        </EmptyState>
        <Link
          href="/"
          className="mt-6 flex h-10 items-center justify-center rounded bg-primary text-sm font-medium text-primary-foreground transition-tesla hover:bg-primary/90"
        >
          {t("Go to your car")}
        </Link>
      </div>
    </main>
  );
}
