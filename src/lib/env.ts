/**
 * Typed, validated server environment.
 *
 * Only variables that exist today are declared. Each later phase adds its own
 * (Supabase in Phase 2, AI provider in Phase 7, and so on) next to the code
 * that needs them, so a missing secret fails fast with a clear message.
 *
 * No secret values are ever included in error messages.
 */
export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export const APP_ENVS = ["development", "preview", "production"] as const;
export type AppEnv = (typeof APP_ENVS)[number];

export type ServerEnv = {
  appEnv: AppEnv;
  logLevel: LogLevel;
};

type RawEnv = Record<string, string | undefined>;

function pick<T extends readonly string[]>(
  raw: RawEnv,
  key: string,
  allowed: T,
  fallback: T[number],
  problems: string[],
): T[number] {
  const value = raw[key]?.trim();
  if (!value) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T[number];
  problems.push(`${key} must be one of: ${allowed.join(", ")}`);
  return fallback;
}

export class EnvError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Invalid environment configuration:\n- ${problems.join("\n- ")}`);
    this.name = "EnvError";
    this.problems = problems;
  }
}

/** Parse and validate. Throws EnvError listing every problem found. */
export function parseServerEnv(raw: RawEnv = process.env): ServerEnv {
  const problems: string[] = [];

  const defaultAppEnv: AppEnv =
    raw.NODE_ENV === "production" ? "production" : "development";
  const appEnv = pick(raw, "APP_ENV", APP_ENVS, defaultAppEnv, problems);

  // Quiet by default in production, chatty in development.
  const defaultLevel: LogLevel = appEnv === "development" ? "debug" : "info";
  const logLevel = pick(raw, "LOG_LEVEL", LOG_LEVELS, defaultLevel, problems);

  if (problems.length > 0) throw new EnvError(problems);
  return { appEnv, logLevel };
}

let cached: ServerEnv | undefined;

/** Validated env, parsed once per process. Server-side only. */
export function getServerEnv(): ServerEnv {
  cached ??= parseServerEnv();
  return cached;
}
