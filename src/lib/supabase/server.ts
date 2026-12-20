import { auth } from "@clerk/nextjs/server";
import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "./public-env";

/**
 * Supabase client for Server Components, Server Actions and Route Handlers.
 * Create a new one per request; never keep it in a module-level variable.
 *
 * It acts as the signed-in Clerk user: the publishable key plus the user's
 * Clerk session token, so Row Level Security still applies. With no session
 * the token is null and the request runs as anonymous, which the policies
 * deny. Privileged server-only access is a separate concern and is not
 * created here.
 */
export async function createSupabaseServerClient() {
  const { url, publishableKey } = getPublicSupabaseEnv();
  return createClient(url, publishableKey, {
    accessToken: async () => (await auth()).getToken(),
  });
}
