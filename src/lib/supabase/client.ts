import { createBrowserClient } from "@supabase/ssr";
import { getPublicSupabaseEnv } from "./public-env";

/**
 * Supabase client for Client Components. Uses only the publishable key, so
 * every read and write is limited by Row Level Security for the signed-in user.
 */
export function createSupabaseBrowserClient() {
  const { url, publishableKey } = getPublicSupabaseEnv();
  return createBrowserClient(url, publishableKey);
}
