import type { NextRequest } from "next/server";
import { refreshSession } from "./lib/supabase/session";

/**
 * Runs before every matched request to keep Supabase session cookies fresh.
 * It does not authorize or redirect; see lib/supabase/session.ts.
 */
export async function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = {
  matcher: [
    // Skip static assets, image optimisation and the health check.
    "/((?!_next/static|_next/image|favicon.ico|api/health|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
