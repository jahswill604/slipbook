/**
 * Provider-independent AI interface.
 *
 * Business code depends on these types only, never on a vendor SDK or URL, so
 * a provider can be swapped without touching invoice logic (ARCHITECTURE.md).
 *
 * Rules every provider must follow:
 * - The model's output is untrusted. It is validated by the caller's
 *   `validate` function before it is returned as `ok: true`.
 * - Failure is a typed result, never a guessed value. Callers treat any
 *   failure as "needs review".
 * - Error messages never contain the API key, the image, or model output.
 */

/** Image formats accepted by the vision providers we use. */
export const AI_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export type AiImageMimeType = (typeof AI_IMAGE_MIME_TYPES)[number];

export type AiImage = {
  mimeType: string;
  bytes: Uint8Array;
};

export type ValidationResult<T> =
  | { ok: true; value: T }
  /** `issues` name fields and problems only. Never include the offending values. */
  | { ok: false; issues: string[] };

export type StructuredRequest<T> = {
  /** Instructions. Must tell the model to use null for anything not visible. */
  prompt: string;
  image: AiImage;
  /** Short identifier, letters/digits/underscore/hyphen. */
  schemaName: string;
  /** JSON Schema describing the expected output. */
  jsonSchema: Record<string, unknown>;
  /** Checks the parsed JSON. Plug in a schema library here. */
  validate: (data: unknown) => ValidationResult<T>;
};

export const AI_ERROR_CODES = [
  "not_configured",
  "unsupported_image",
  "image_too_large",
  "rate_limited",
  "timeout",
  "provider_error",
  "empty_response",
  "invalid_json",
  "schema_mismatch",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export type AiError = {
  code: AiErrorCode;
  /** Safe to log and show to staff. Contains no secrets or document content. */
  message: string;
  /** True when the same request may succeed if retried later. */
  retryable: boolean;
  /** Set for rate limits when the provider says how long to wait. */
  retryAfterSeconds?: number;
  /** Field-level problems for `schema_mismatch`. */
  issues?: string[];
};

export type AiUsage = { inputTokens?: number; outputTokens?: number };

export type AiResult<T> =
  | { ok: true; value: T; model: string; usage?: AiUsage }
  | { ok: false; error: AiError };

export interface AiProvider {
  readonly name: string;
  readonly model: string;
  extractStructured<T>(request: StructuredRequest<T>): Promise<AiResult<T>>;
}

export function aiFailure<T>(error: AiError): AiResult<T> {
  return { ok: false, error };
}
