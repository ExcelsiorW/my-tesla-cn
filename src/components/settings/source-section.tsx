import { ExternalLink } from "lucide-react";
import { useLanguage, useT } from "@/components/language-provider";
import { project, type SourceLinks } from "@/lib/project";
import { SettingRow, SettingsSection } from "./controls";

function SourceLink({ href, label }: { href: string; label: string }) {
  const t = useT();

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-medium underline underline-offset-4"
    >
      {label}
      <ExternalLink aria-hidden className="size-4" />
      <span className="sr-only">{t("Opens in a new tab")}</span>
    </a>
  );
}

export function SourceSection({ links }: { links: SourceLinks }) {
  const t = useT();
  const language = useLanguage();

  return (
    <SettingsSection id="source" title={t("Source code")}>
      <SettingRow
        label={project.repository}
        hint={
          links.revision
            ? t("Build commit · {0}", links.revision.slice(0, 7))
            : t(
                "Build commit unknown. The latest code on {0} may differ from this build.",
                project.branch,
              )
        }
        control={<SourceLink href={links.source} label={t("View source")} />}
      />
      <SettingRow
        label={project.upstream}
        hint={t("Upstream base · {0}", project.upstreamRevision.slice(0, 7))}
        control={
          <SourceLink href={links.compare} label={t("Compare with upstream")} />
        }
      />
      <SettingRow
        label={t("License")}
        control={<SourceLink href={links.license} label="AGPL-3.0-or-later" />}
      />
      <div className="space-y-1 border-t border-border py-4 text-sm text-muted-foreground">
        {language !== "en" && <p>{t(project.teslamateDisclaimer)}</p>}
        <p lang="en">{project.teslamateDisclaimer}</p>
      </div>
    </SettingsSection>
  );
}
