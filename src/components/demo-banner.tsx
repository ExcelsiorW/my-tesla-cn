import { getT } from "@/lib/web-locale";
import Link from "next/link";
import { project } from "@/lib/project";

export async function DemoBanner() {
  const t = await getT();

  return (
    <div className="demo-banner bg-primary text-primary-foreground">
      <div className="mx-auto flex h-9 max-w-5xl items-center justify-between gap-4 px-5 text-xs sm:text-sm">
        <p className="truncate">
          {t("Demo with synthetic data around Phoenix, Arizona")}
        </p>
        <div className="flex shrink-0 items-center gap-4 font-medium">
          <Link href="/" className="underline-offset-4 hover:underline">
            {t("About")} {project.name}
          </Link>
          <a
            href={project.installUrl}
            target="_blank"
            rel="noreferrer"
            className="hidden underline-offset-4 hover:underline sm:inline"
          >
            {t("Install it")}
          </a>
        </div>
      </div>
    </div>
  );
}
