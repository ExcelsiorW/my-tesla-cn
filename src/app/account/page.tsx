import { getT, getWebFormatter } from "@/lib/web-locale";
import { CalendarDays, KeyRound, Laptop, Smartphone } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import {
  InviteForm,
  PasswordForm,
  RemoveMemberButton,
  RevokeButton,
  ScriptTokenForm,
  SignOutButton,
  SignOutOthersButton,
} from "@/components/auth/account-forms";
import { BackLink } from "@/components/back-link";
import { Panel } from "@/components/panel";
import { removeMember, revokeInvite, revokeSession } from "@/lib/auth/actions";
import { authStore, currentSession } from "@/lib/auth/session";
import type { Session } from "@/lib/auth/store";
import { isDemoMode } from "@/lib/demo/mode";
import type { Translate } from "@/lib/language";

export const instant = false;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("Account"),
    robots: { index: false, follow: false },
  };
}

function sessionTitle(session: Session, t: Translate): string {
  if (session.kind === "web") return t("Browser");
  if (session.platform === "script")
    return t("Script token: {0}", String(session.name));
  if (session.platform === "calendar")
    return t("Calendar: {0}", String(session.name));
  return session.name ?? t("Phone");
}

export default async function AccountPage() {
  const t = await getT();

  await connection();
  if (isDemoMode()) redirect("/");
  const signedIn = await currentSession();
  if (signedIn?.session.kind !== "web") redirect("/login?next=/account");
  const { user, session: current } = signedIn;
  const now = new Date();
  const [f, sessions] = await Promise.all([
    getWebFormatter(),
    Promise.resolve(authStore().listSessions(user.id, now.getTime())),
  ]);
  const active = sessions.filter((session) => session.status === "active");
  const admin = user.role === "admin";
  const people = admin ? authStore().listUsers() : [];
  const invites = admin ? authStore().listInvites(now.getTime()) : [];
  const rootId = admin ? authStore().rootId() : null;
  const when = (time: number) =>
    t("{0} at {1}", f.dayInline(new Date(time), now), f.clock(new Date(time)));

  return (
    <main className="mx-auto w-full max-w-3xl px-5 pt-6 pb-24 md:pt-10">
      <BackLink href="/" label={t("Dashboard")} />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            {admin ? t("Admin") : t("Member")} · {user.email}
          </p>
          <h1 className="mt-1 text-[32px] leading-[1.2] font-medium md:text-[40px]">
            {user.name}
          </h1>
        </div>
        <SignOutButton />
      </div>

      <div className="mt-10 space-y-6">
        <Panel
          title={t("Sessions and phones")}
          action={active.length > 1 ? <SignOutOthersButton /> : undefined}
        >
          <ul className="mt-2 divide-y divide-border">
            {active.map((session) => {
              const Icon =
                session.kind === "web"
                  ? Laptop
                  : session.platform === "script"
                    ? KeyRound
                    : session.platform === "calendar"
                      ? CalendarDays
                      : Smartphone;
              const mine = session.id === current.id;
              return (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 text-sm">
                      <p className="font-medium">
                        {sessionTitle(session, t)}
                        {mine && (
                          <span className="ml-2 text-xs font-normal text-good">
                            {t("This session")}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 truncate text-muted-foreground">
                        {[
                          t("Last used {0}", when(session.lastUsedAt)),
                          session.ip,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      <p className="mt-0.5 text-xs text-subtle">
                        {t("Signed in {0}", when(session.createdAt))}
                      </p>
                    </div>
                  </div>
                  {!mine && (
                    <RevokeButton
                      action={revokeSession.bind(null, session.id)}
                      label={t("Sign out {0}", sessionTitle(session, t))}
                    >
                      {t("Sign out")}
                    </RevokeButton>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>

        {admin && (
          <Panel title={t("People")}>
            <p className="max-w-md text-sm text-muted-foreground">
              {t(
                "Everyone here sees every car and keeps their own Settings. Only an admin invites and removes people.",
              )}
            </p>
            <ul className="mt-2 divide-y divide-border">
              {people.map((person) => (
                <li
                  key={person.id}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {person.name}
                      {person.id === user.id && (
                        <span className="ml-2 text-xs font-normal text-good">
                          {t("You")}
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-muted-foreground">
                      {person.email} ·{" "}
                      {person.role === "admin" ? t("Admin") : t("Member")}
                    </p>
                    <p className="mt-0.5 text-xs text-subtle">
                      {t("Joined {0}", when(person.createdAt))}
                    </p>
                  </div>
                  {person.id !== user.id && person.id !== rootId && (
                    <RemoveMemberButton
                      name={person.name}
                      action={removeMember.bind(null, person.id)}
                    />
                  )}
                </li>
              ))}
              {invites.map((invite) => (
                <li
                  key={invite.id}
                  className="flex items-center justify-between gap-4 py-4"
                >
                  <div className="min-w-0 text-sm">
                    <p className="truncate font-medium">{invite.email}</p>
                    <p className="mt-0.5 text-muted-foreground">
                      {t(
                        "Invited · the link works until {0}",
                        when(invite.expiresAt),
                      )}
                    </p>
                  </div>
                  <RevokeButton
                    action={revokeInvite.bind(null, invite.id)}
                    label={t("Revoke the invite for {0}", invite.email)}
                  >
                    {t("Revoke")}
                  </RevokeButton>
                </li>
              ))}
            </ul>
            <div className="mt-4 max-w-sm">
              <InviteForm />
            </div>
          </Panel>
        )}

        <Panel title={t("Tokens for scripts")}>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            {t(
              "A script or a home automation reads the API with a token. It lasts 90 days after its last use, and the list above can revoke it.",
            )}
          </p>
          <div className="mt-4 max-w-sm">
            <ScriptTokenForm />
          </div>
        </Panel>

        <Panel title={t("Password")}>
          <div className="mt-4 max-w-sm">
            <PasswordForm />
          </div>
        </Panel>
      </div>
    </main>
  );
}
