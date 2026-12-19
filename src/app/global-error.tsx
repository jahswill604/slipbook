"use client";

import "@fontsource-variable/inter";
import "./globals.css";

/**
 * Last-resort boundary that replaces the root layout. It must render its own
 * document, so it imports the global styles itself.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    typeof error === "object" && error !== null && "digest" in error
      ? String((error as { digest: unknown }).digest)
      : undefined;

  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col items-center justify-center px-4 text-center">
        <title>Something went wrong</title>
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-base text-muted">
          The app hit an unexpected problem. Please try again.
        </p>
        {digest ? (
          <p className="mt-3 text-sm text-muted">
            Reference: <code>{digest}</code>
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-5 text-base font-semibold text-white hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          Try again
        </button>
      </body>
    </html>
  );
}
