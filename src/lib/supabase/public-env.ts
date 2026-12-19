import { EnvError } from "../env";

/**
 * Public (browser-safe) Supabase configuration.
 *
 * Only the project URL and the publishable key belong here. The service-role
 * or secret key must never be read in code that can reach the browser, so
 * this parser actively rejects it. Error messages never echo values.
 */
export type PublicSupabaseEnv = {
  url: string;
  publishableKey: string;
};

type RawEnv = Record<string, string | undefined>;

function jwtRole(token: string): string | null {
  const parts = token.split(".");
  const body = parts[1];
  if (parts.length !== 3 || !body) return null;
  try {
    const payload = JSON.parse(
      atob(body.replace(/-/g, "+").replace(/_/g, "/")),
    ) as { role?: unknown };
    return typeof payload.role === "string" ? payload.role : null;
  } catch {
    return null;
  }
}

function parseUrl(value: string | undefined, problems: string[]): string {
  const key = "NEXT_PUBLIC_SUPABASE_URL";
  const trimmed = value?.trim();
  if (!trimmed) {
    problems.push(`${key} is required`);
    return "";
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    problems.push(`${key} must be a valid URL`);
    return "";
  }
  const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocal)) {
    problems.push(`${key} must use https (http is allowed only for localhost)`);
    return "";
  }
  if (url.username || url.password) {
    problems.push(`${key} must not contain credentials`);
    return "";
  }
  return url.origin;
}

function parseKey(value: string | undefined, problems: string[]): string {
  const key = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
  const trimmed = value?.trim();
  if (!trimmed) {
    problems.push(`${key} is required`);
    return "";
  }
  if (trimmed.startsWith("sb_secret_") || jwtRole(trimmed) === "service_role") {
    problems.push(`${key} must be a publishable key, not a secret or service-role key`);
    return "";
  }
  if (trimmed.startsWith("sb_publishable_") || jwtRole(trimmed) === "anon") {
    return trimmed;
  }
  problems.push(`${key} must be a Supabase publishable (or legacy anon) key`);
  return "";
}

/** Parse and validate. Throws EnvError listing every problem found. */
export function parsePublicSupabaseEnv(raw: RawEnv): PublicSupabaseEnv {
  const problems: string[] = [];
  const url = parseUrl(raw.NEXT_PUBLIC_SUPABASE_URL, problems);
  const publishableKey = parseKey(
    raw.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    problems,
  );
  if (problems.length > 0) throw new EnvError(problems);
  return { url, publishableKey };
}

let cached: PublicSupabaseEnv | undefined;

/**
 * Validated public config, parsed once. Each variable is referenced by its
 * full name because Next.js only inlines NEXT_PUBLIC_* values it can see
 * statically.
 */
export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  cached ??= parsePublicSupabaseEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
  return cached;
}
