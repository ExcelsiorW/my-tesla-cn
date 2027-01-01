"use client";

import { useT, useLanguage } from "@/components/language-provider";

import { useEffect, useState } from "react";
import { durationText } from "@/lib/format";

const tickMs = 15_000;

export function ChargeCountdown({
  fullAt,
  renderedAt,
}: {
  fullAt: number;
  renderedAt: number;
}) {
  const t = useT();
  const language = useLanguage();

  const [now, setNow] = useState(renderedAt);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), tickMs);
    return () => clearInterval(timer);
  }, []);

  const minutes = (fullAt - Math.max(now, renderedAt)) / 60_000;
  return (
    <span className="tabular">
      {minutes < 1
        ? t("Almost done")
        : t("{0} left", durationText(minutes, language))}
    </span>
  );
}
