/**
 * Only same-site paths are allowed as a post-login destination, so a crafted
 * login link cannot send someone to another website (open redirect).
 */
export function safeNextPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  if (!raw.startsWith("/")) return fallback;
  // "//host" and "/\\host" are treated as other origins by browsers.
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  // Control characters can be used to smuggle a different target.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return fallback;
  try {
    const parsed = new URL(raw, "http://placeholder.invalid");
    if (parsed.origin !== "http://placeholder.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
