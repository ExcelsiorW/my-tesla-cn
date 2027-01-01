"use client";

import { useT } from "@/components/language-provider";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/empty-state";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const t = useT();

  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-5">
      <div className="w-full">
        <EmptyState title={t("The dashboard cannot read the data")}>
          {t("The TeslaMate database did not answer. Try again in a moment.")}
        </EmptyState>
        <Button
          onClick={reset}
          className="mt-6 h-10 w-full rounded text-sm transition-tesla"
        >
          {t("Try again")}
        </Button>
      </div>
    </main>
  );
}
