"use client";

import { useT } from "@/components/language-provider";

import { useActionState } from "react";
import { passwordLength } from "@/lib/auth/password-rules";
import { joinWithInvite, type FormResult } from "@/lib/auth/actions";
import { FormMessage, SubmitButton, TextField } from "./fields";

const initial: FormResult = { error: null };

export function JoinForm({ token, email }: { token: string; email: string }) {
  const t = useT();

  const [state, action] = useActionState(joinWithInvite, initial);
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
        label={t("Your name")}
        name="name"
        autoComplete="name"
        defaultValue={state.values?.name}
        required
        autoFocus
      />
      <TextField
        label={t("Password")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={passwordLength.min}
        maxLength={passwordLength.max}
        required
        hint={t(
          "At least {0} characters. A few words in a row work well.",
          passwordLength.min,
        )}
      />
      <TextField
        label={t("Password again")}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
      />
      <FormMessage error={state.error} />
      <SubmitButton>{t("Create the account")}</SubmitButton>
    </form>
  );
}
