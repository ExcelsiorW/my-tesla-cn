"use client";

import { Download } from "lucide-react";
import { useT } from "@/components/language-provider";
import type { BriefingCard } from "@/lib/app/contract";

function download(card: BriefingCard, dates: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 340 + card.metrics.length * 154;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#171a20";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  function line(
    text: string,
    x: number,
    y: number,
    size: number,
    color = "#ffffff",
  ) {
    ctx!.font = `500 ${size}px Inter, sans-serif`;
    ctx!.fillStyle = color;
    ctx!.fillText(text, x, y, 940);
  }
  line("MY TESLA", 70, 90, 30, "#a3bfff");
  line(card.title, 70, 185, 64);
  line(dates, 70, 247, 34, "#cfD2d8");
  card.metrics.forEach(({ label, value, detail }, index) => {
    const y = 306 + 154 * index;
    ctx.fillStyle = "#393c41";
    ctx.fillRect(70, y, 940, 2);
    line(label, 70, y + 68, 36, "#c6cad0");
    ctx.textAlign = "right";
    line(value, 1010, y + 70, 48);
    if (detail) line(detail, 1010, y + 121, 29, "#c6cad0");
    ctx.textAlign = "left";
  });
  const link = document.createElement("a");
  link.href = canvas.toDataURL("image/png");
  link.download = `my-tesla-${dates.split(" · ")[0].replaceAll(" – ", "_")}.png`;
  link.click();
}

export function DownloadBrief({
  card,
  dates,
}: {
  card: BriefingCard;
  dates: string;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className="inline-flex min-h-9 items-center gap-1.5 rounded px-2 text-sm font-medium hover:bg-accent"
      onClick={() => download(card, dates)}
    >
      <Download className="size-4" aria-hidden />
      {t("Save image")}
    </button>
  );
}
