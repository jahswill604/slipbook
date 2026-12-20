"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/config/routes";
import { registerAction } from "@/lib/auth/actions";
import { initialAuthState, type AuthFormState } from "@/lib/auth/state";
import { PASSWORD_MIN_LENGTH } from "@/lib/auth/validation";

export function CheckEmailNotice({ email }: { email?: string }) {
  return (
    <Card className="flex flex-col gap-3 p-6">
      <h1 className="text-2xl font-bold text-foreground">Check your email</h1>
      <p role="status" className="text-base text-foreground">
        We sent a confirmation link{email ? ` to ${email}` : ""}. Open it to activate
        your account, then log in.
      </p>
      <Link href={ROUTES.login} className="text-sm font-semibold text-primary underline">
        Go to log in
      </Link>
    </Card>
  );
}

export function RegisterForm() {
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(
    registerAction,
    initialAuthState,
  );

  if (state.status === "success") return <CheckEmailNotice email={state.email} />;

  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-foreground">Create your account</h1>
        <p className="text-sm text-muted">Start digitising your receipts.</p>
      </div>

      <form action={formAction} className="flex flex-col gap-4">
        <Input
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state.email}
          error={state.fieldErrors?.email}
        />
        <Input
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={state.fieldErrors?.password}
        />
        {state.status === "error" && state.message ? (
          <p role="alert" className="text-sm text-error-text">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" loading={pending}>
          Create account
        </Button>
      </form>

      <p className="text-sm text-muted">
        Already registered?{" "}
        <Link href={ROUTES.login} className="font-semibold text-primary underline">
          Log in
        </Link>
      </p>
    </Card>
  );
}
