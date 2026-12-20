/**
 * Rules for a business logo file. Pure code with no server or browser
 * dependencies, so the upload screen (quick feedback) and the server actions
 * (the check that counts) use the same limits. The database and the storage
 * bucket (20261220000009_vendor_branding.sql) enforce them again.
 *
 * JPEG, PNG and WebP only. SVG is refused on purpose: it can carry script.
 * HEIC is refused because a logo is shown in browsers and drawn into PDFs.
 */

export const LOGO_BUCKET = "vendor-logos";
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;
/** How long a signed display URL for the logo stays valid, in seconds. */
export const LOGO_URL_SECONDS = 60 * 60;

export const LOGO_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type LogoMime = (typeof LOGO_MIME_TYPES)[number];

export function isLogoMime(value: unknown): value is LogoMime {
  return (
    typeof value === "string" &&
    (LOGO_MIME_TYPES as readonly string[]).includes(value)
  );
}

const BY_EXTENSION: Record<string, LogoMime> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * The file type to use for a logo upload. Browsers sometimes report an empty
 * type, so the file extension is the fallback. The real content is checked
 * again on the server either way.
 */
export function resolveLogoMime(type: string, fileName: string): LogoMime | null {
  const lowered = type.trim().toLowerCase();
  if (lowered === "image/jpg") return "image/jpeg";
  if (isLogoMime(lowered)) return lowered;
  if (lowered === "" || lowered === "application/octet-stream") {
    const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
    return BY_EXTENSION[extension] ?? null;
  }
  return null;
}

export type LogoFileCheck = { ok: true; mime: LogoMime } | { ok: false; message: string };

/** Quick checks on a chosen file before anything is uploaded. */
export function checkLogoFile(file: { type: string; name: string; size: number }): LogoFileCheck {
  const mime = resolveLogoMime(file.type, file.name);
  if (!mime) {
    return { ok: false, message: "Choose a logo in JPEG, PNG or WebP format." };
  }
  if (file.size < 1) {
    return { ok: false, message: "That file is empty. Choose another one." };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return { ok: false, message: "That file is larger than 2 MB. Choose a smaller logo." };
  }
  return { ok: true, mime };
}

const PATH_PATTERN =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/logo\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i;

const MIME_BY_PATH_EXTENSION: Record<string, LogoMime> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

/**
 * Reads a logo storage path of the form `<vendor id>/logo/<id>.<ext>`.
 * Returns null for anything else, including paths with extra segments or
 * traversal such as `../`.
 */
export function parseLogoPath(path: unknown): { vendorId: string; mime: LogoMime } | null {
  if (typeof path !== "string") return null;
  const match = PATH_PATTERN.exec(path);
  if (!match) return null;
  const mime = MIME_BY_PATH_EXTENSION[match[2].toLowerCase()];
  return mime ? { vendorId: match[1].toLowerCase(), mime } : null;
}

/** True when `path` is a well-formed logo path inside this vendor's own folder. */
export function isOwnLogoPath(path: unknown, vendorId: string): boolean {
  const parsed = parseLogoPath(path);
  return parsed !== null && parsed.vendorId === vendorId.toLowerCase();
}
