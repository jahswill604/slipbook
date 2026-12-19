"use client";

import Link from "next/link";
import { ErrorView } from "@/components/feedback/error-view";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/config/routes";

export default function RouteError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  // Server Component errors arrive with a generic message and a digest that
  // matches the server log. Never display error.message to the user.
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : undefined;

  return (
    <ErrorView
      title="Something went wrong"
      description="We could not load this page. You can try again, or go back to the start."
      digest={digest}
    >
      <Button onClick={() => retry()}>Try again</Button>
      <Link
        href={ROUTES.home}
        className="text-sm font-semibold text-primary hover:text-primary-hover"
      >
        Go to home
      </Link>
    </ErrorView>
  );
}
