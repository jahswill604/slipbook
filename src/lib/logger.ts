/**
 * Structured JSON logger with redaction.
 *
 * Customer information (names, phones, emails), credentials and tokens must
 * never reach logs (SECURITY.md). Redaction is by key name, applied recursively,
 * so a careless `logger.info("saved", { customer })` cannot leak a record.
 * Prefer logging identifiers (ids, counts, status), not content.
 */
import { LOG_LEVELS, parseServerEnv, type LogLevel } from "./env";

export const REDACTED = "[redacted]";

/** Lower-cased key fragments. A key containing any of these is redacted. */
const SENSITIVE_FRAGMENTS = [
  "password",
  "passwd",
  "secret",
  "token",
  "authorization",
  "cookie",
  "apikey",
  "api_key",
  "servicerole",
  "email",
  "phone",
  "customer",
  "address",
  "signature",
  "ocr",
  "rawtext",
  "extracted",
];

const MAX_DEPTH = 6;

function isSensitiveKey(key: string): boolean {
  const lower = key.toLowerCase();
  return SENSITIVE_FRAGMENTS.some((fragment) => lower.includes(fragment));
}

export function redact(value: unknown, depth = 0): unknown {
  if (value === null || typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[max-depth]";
  if (value instanceof Error) {
    // Messages can embed user data; keep the type only.
    return { name: value.name };
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    out[key] = isSensitiveKey(key) ? REDACTED : redact(inner, depth + 1);
  }
  return out;
}

export type LogFields = Record<string, unknown>;
export type LogSink = (line: string, level: LogLevel) => void;

export type Logger = {
  debug(message: string, fields?: LogFields): void;
  info(message: string, fields?: LogFields): void;
  warn(message: string, fields?: LogFields): void;
  error(message: string, fields?: LogFields): void;
  child(fields: LogFields): Logger;
};

const defaultSink: LogSink = (line, level) => {
  const write = level === "error" || level === "warn" ? console.error : console.log;
  write(line);
};

export function createLogger(options?: {
  level?: LogLevel;
  sink?: LogSink;
  base?: LogFields;
  now?: () => Date;
}): Logger {
  const level = options?.level ?? parseServerEnv().logLevel;
  const sink = options?.sink ?? defaultSink;
  const base = options?.base ?? {};
  const now = options?.now ?? (() => new Date());
  const threshold = LOG_LEVELS.indexOf(level);

  function emit(at: LogLevel, message: string, fields?: LogFields) {
    if (LOG_LEVELS.indexOf(at) < threshold) return;
    const entry = {
      time: now().toISOString(),
      level: at,
      message,
      ...(redact({ ...base, ...fields }) as LogFields),
    };
    sink(JSON.stringify(entry), at);
  }

  return {
    debug: (m, f) => emit("debug", m, f),
    info: (m, f) => emit("info", m, f),
    warn: (m, f) => emit("warn", m, f),
    error: (m, f) => emit("error", m, f),
    child: (fields) =>
      createLogger({ level, sink, now, base: { ...base, ...fields } }),
  };
}

let shared: Logger | undefined;

/** Process-wide logger configured from the validated environment. */
export function getLogger(): Logger {
  shared ??= createLogger();
  return shared;
}
