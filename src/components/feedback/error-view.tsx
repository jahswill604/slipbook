import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";

type ErrorViewProps = {
  title: string;
  description: string;
  /** Support reference; matches the server log entry. */
  digest?: string;
  children?: ReactNode;
};

/** Shared layout for error and not-found screens. */
export function ErrorView({ title, description, digest, children }: ErrorViewProps) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md p-6 text-center">
        <h1 className="text-2xl font-bold text-foreground">{title}</h1>
        <p className="mt-2 text-base text-muted">{description}</p>
        {digest ? (
          <p className="mt-3 text-sm text-muted">
            Reference: <code>{digest}</code>
          </p>
        ) : null}
        {children ? (
          <div className="mt-6 flex flex-col items-center gap-3">{children}</div>
        ) : null}
      </Card>
    </main>
  );
}
