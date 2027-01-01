"use client";

import { useT } from "@/components/language-provider";

import Link from "next/link";
import { useActionState } from "react";
import { passwordLength } from "@/lib/auth/password-rules";
import { resetPassword, type FormResult } from "@/lib/auth/actions";
import { FormMessage, SubmitButton, TextField } from "./fields";

const initial: FormResult = { error: null };

export function ResetForm({ token, email }: { token: string; email: string }) {
  const t = useT();

  const [state, action] = useActionState(resetPassword, initial);
  if (state.done) {
    return (
      <div className="space-y-5">
        <FormMessage error={null} done={state.done} />
        <Link
          href="/login"
          className="inline-flex h-11 w-full items-center justify-center rounded bg-primary px-5 text-sm font-medium text-primary-foreground transition-tesla hover:bg-primary/90"
        >
          {t("Sign in")}
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <TextField
        label={t("Email")}
        name="email"
        type="email"
        autoComplete="username"
        value={email}
        readOnly
      />
      <TextField
        label={t("New password")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={passwordLength.min}
        maxLength={passwordLength.max}
        required
        autoFocus
        hint={t(
          "At least {0} characters. Every session and phone of this account signs out.",
          passwordLength.min,
        )}
      />
      <TextField
        label={t("New password again")}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
      />
      <FormMessage error={state.error} />
      <SubmitButton>{t("Set the new password")}</SubmitButton>
    </form>
  );
}
