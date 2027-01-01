"use client";

import { useT } from "@/components/language-provider";

import { CalendarPlus } from "lucide-react";
import { useState, useTransition } from "react";
import { createCalendarLink, type CalendarLink } from "@/lib/auth/actions";
import { CopyField } from "@/components/copy-field";
import { calendarScopes, type CalendarScope } from "@/lib/calendar";
import { Select, SettingRow } from "./controls";

const buttonClass =
  "inline-flex h-10 items-center justify-center gap-2 rounded px-5 text-sm font-medium transition-tesla disabled:opacity-60";

export function CalendarLinkPanel({
  carId,
  carName,
}: {
  carId: number;
  carName: string;
}) {
  const t = useT();

  const [created, setCreated] = useState<{
    carId: number;
    scope: CalendarScope;
    link: CalendarLink;
  } | null>(null);
  const [scope, setScope] = useState<CalendarScope>("all");
  const [pending, startTransition] = useTransition();
  const link =
    created?.carId === carId && created.scope === scope ? created.link : null;
  return (
    <div className="space-y-4 py-5">
      <p className="max-w-md text-sm text-muted-foreground">
        {t(
          "A calendar app shows the drives and charges of {0} from the last year, and checks for new ones every hour. Anyone with the link sees them, so keep it private. Account lists each link and can revoke it.",
          carName,
        )}
      </p>
      <SettingRow
        label={t("Show in the calendar")}
        hint={t(
          "Each link keeps its own choice. Make one link for each calendar.",
        )}
        control={
          <Select
            label={t("Show in the calendar")}
            value={scope}
            options={calendarScopes.map((option) => ({
              ...option,
              label: t(option.label),
            }))}
            onChange={setScope}
          />
        }
      />
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const link = await createCalendarLink(carId, scope);
            setCreated({ carId, scope, link });
          })
        }
        className={`${buttonClass} bg-background hover:bg-accent`}
      >
        <CalendarPlus className="size-4" />
        {t("Make a calendar link")}
      </button>
      {link?.ok === false && (
        <p role="alert" className="text-sm text-destructive">
          {t(link.message)}
        </p>
      )}
      {link?.ok && (
        <div role="status" className="space-y-3 rounded-lg bg-background p-4">
          <p className="text-sm font-medium">{t("Calendar link")}</p>
          <CopyField label={t("calendar link")} value={link.url} />
          <p className="text-xs text-subtle">
            {t("It shows only once. Anyone with the link can read the feed.")}
          </p>
          <a
            href={link.subscribe}
            className={`${buttonClass} bg-primary text-primary-foreground hover:bg-primary/90`}
          >
            {t("Subscribe in the calendar app")}
          </a>
        </div>
      )}
    </div>
  );
}
