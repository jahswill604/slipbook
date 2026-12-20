"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/config/routes";
import { loginAction } from "@/lib/auth/actions";
import { initialAuthState } from "@/lib/auth/state";

export type LoginFormProps = {
  /** Already-sanitised path to open after login. */
  next?: string;
  /** Informational message, for example from a failed confirmation link. */
  notice?: string;
};

export function LoginForm({ next, notice }: LoginFormProps) {
  const [state, formAction, pending] = useActionState(loginAction, initialAuthState);

  return (
    <Card className="flex flex-col gap-5 p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold text-foreground">Welcome back</h1>
        <p className="text-sm text-muted">Log in to manage your receipts.</p>
      </div>

      {notice ? (
        <p role="status" className="text-sm text-foreground">
          {notice}
        </p>
      ) : null}

      <form action={formAction} className="flex flex-col gap-4">
        {next ? <input type="hidden" name="next" value={next} /> : null}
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
          autoComplete="current-password"
          required
          error={state.fieldErrors?.password}
        />
        {state.status === "error" && state.message ? (
          <p role="alert" className="text-sm text-error-text">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" loading={pending}>
          Log in
        </Button>
      </form>

      <p className="text-sm text-muted">
        New here?{" "}
        <Link href={ROUTES.register} className="font-semibold text-primary underline">
          Create an account
        </Link>
      </p>
    </Card>
  );
}
