import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getLogger } from "../logger";
import { getPublicSupabaseEnv } from "./public-env";

/**
 * Refreshes the Supabase session cookies for one request.
 *
 * Server Components cannot write cookies, so this runs in the proxy, before
 * the page renders. It asks Supabase to verify the session (getUser, which
 * checks the token with the Auth server rather than trusting the cookie) and
 * copies any refreshed cookies onto both the request and the response.
 *
 * This does NOT authorize anything and never redirects. Access to protected
 * pages and data is enforced per route on the server and by Row Level
 * Security. Because of that, a failure here fails open: the request continues
 * without a refresh and the problem is logged (error type only, no values).
 */
export async function refreshSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  try {
    const { url, publishableKey } = getPublicSupabaseEnv();
    const supabase = createServerClient(url, publishableKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
          // Responses that set session cookies must never be shared or cached.
          response.headers.set("Cache-Control", "private, no-store");
        },
      },
    });

    await supabase.auth.getUser();
  } catch (error) {
    try {
      getLogger().warn("session refresh skipped", {
        errorType: error instanceof Error ? error.name : "unknown",
      });
    } catch {
      // Logging must never break a request.
    }
  }

  return response;
}
