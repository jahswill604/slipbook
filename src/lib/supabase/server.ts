import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "./public-env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Create a new one per request; never keep it in a module-level variable.
 * It acts as the signed-in user (publishable key + session cookies), so Row
 * Level Security still applies. Privileged server-only access is a separate
 * concern and is not created here.
 */
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getPublicSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. This is safe to ignore
          // because the session-refresh proxy writes them instead.
        }
      },
    },
  });
}
