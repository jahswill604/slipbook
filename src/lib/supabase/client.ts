import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "./public-env";

/**
 * Supabase client for Client Components. Uses only the publishable key plus
 * the signed-in user's session token, so every read and write is limited by
 * Row Level Security.
 *
 * `getToken` returns the current Clerk session token (or null when signed
 * out). Passing it in keeps this file free of any React or Clerk dependency,
 * and it is called for every request so the token never goes stale.
 */
export function createSupabaseBrowserClient(
  getToken: () => Promise<string | null>,
) {
  const { url, publishableKey } = getPublicSupabaseEnv();
  return createClient(url, publishableKey, { accessToken: getToken });
}
