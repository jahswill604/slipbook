import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { safeNextPath } from "@/lib/auth/redirect";

export const metadata: Metadata = { title: "Log in" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Reading search params is request-time data. With Cache Components enabled it
 * must sit inside <Suspense>, so the static shell (the plain form) is served
 * immediately and the `next` and notice values are filled in per request.
 */
async function LoginWithParams({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? safeNextPath(params.next) : undefined;
  const notice =
    params.error === "confirm_failed"
      ? "That confirmation link did not work. If you already confirmed your email, log in below."
      : undefined;

  return <LoginForm next={next} notice={notice} />;
}

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<LoginForm />}>
      <LoginWithParams searchParams={searchParams} />
    </Suspense>
  );
}
