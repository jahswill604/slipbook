import { headers } from "next/headers";

/**
 * Origin used to build the confirmation link in the signup email. Supabase
 * only honours redirect URLs on its allow-list and otherwise falls back to the
 * configured Site URL, so a forged Host header cannot redirect users elsewhere.
 */
export async function getRequestOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return "http://localhost:3000";
  const local = host.startsWith("localhost") || host.startsWith("127.0.0.1");
  const proto = h.get("x-forwarded-proto") ?? (local ? "http" : "https");
  return `${proto}://${host}`;
}
