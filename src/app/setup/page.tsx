import { getT } from "@/lib/web-locale";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/components/auth/auth-card";
import { SetupForm } from "@/components/auth/setup-form";
import { authStore } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/demo/mode";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Set up"),
    robots: { index: false, follow: false },
  };
}

export default async function SetupPage({ searchParams }: PageProps<"/setup">) {
  const t = await getT();

  await connection();
  if (isDemoMode() || authStore().userCount() > 0) notFound();
  const { token } = await searchParams;
  return (
    <AuthCard
      title={t("Create the admin account")}
      intro={t(
        "This is the first account of this My Tesla. It can see every car and change every setting.",
      )}
    >
      <SetupForm token={typeof token === "string" ? token : ""} />
    </AuthCard>
  );
}
