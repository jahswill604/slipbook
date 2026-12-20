/**
 * Rules for receipt template sample files. Pure code with no server or browser
 * dependencies, so the upload screen (for quick feedback) and the server actions
 * (the real check) use exactly the same limits. The database and the storage
 * bucket enforce the same values again.
 */

export const SAMPLE_BUCKET = "receipt-samples";
export const MAX_SAMPLE_BYTES = 10 * 1024 * 1024;
export const MAX_SAMPLES_PER_VENDOR = 5;

export const SAMPLE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
] as const;

export type SampleMime = (typeof SAMPLE_MIME_TYPES)[number];

export function isSampleMime(value: unknown): value is SampleMime {
  return (
    typeof value === "string" &&
    (SAMPLE_MIME_TYPES as readonly string[]).includes(value)
  );
}

const BY_EXTENSION: Record<string, SampleMime> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  heic: "image/heic",
};

/**
 * The file type to use for an upload. Browsers sometimes report an empty type
 * for photos from a phone (HEIC especially), so the file extension is used as a
 * fallback. The real content is checked again on the server either way.
 */
export function resolveSampleMime(type: string, fileName: string): SampleMime | null {
  const lowered = type.trim().toLowerCase();
  if (lowered === "image/jpg") return "image/jpeg";
  if (isSampleMime(lowered)) return lowered;
  if (lowered === "" || lowered === "application/octet-stream") {
    const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
    return BY_EXTENSION[extension] ?? null;
  }
  return null;
}

export type SampleFileCheck =
  | { ok: true; mime: SampleMime }
  | { ok: false; message: string };

/** Quick checks on a chosen file before anything is uploaded. */
export function checkSampleFile(file: {
  type: string;
  name: string;
  size: number;
}): SampleFileCheck {
  const mime = resolveSampleMime(file.type, file.name);
  if (!mime) {
    return {
      ok: false,
      message: "Choose a photo or scan in JPEG, PNG, WebP or HEIC format.",
    };
  }
  if (file.size < 1) {
    return { ok: false, message: "That file is empty. Choose another one." };
  }
  if (file.size > MAX_SAMPLE_BYTES) {
    return {
      ok: false,
      message: "That file is larger than 10 MB. Choose a smaller photo or scan.",
    };
  }
  return { ok: true, mime };
}

/** "2.4 MB", "310 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
