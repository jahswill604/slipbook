/**
 * Reads an uploaded invoice sample with the AI adapter and turns it into a template
 * definition. Pure orchestration: no database, no storage, no screen, so it can be
 * tested with a fake provider.
 *
 * Rules:
 * - The model's answer is untrusted. The adapter runs the definition validator, and the
 *   result is validated again here before it is returned as `analysed`.
 * - Any failure returns the standard fallback template and a failure code. Nothing
 *   from a failed or partial answer is ever kept or guessed.
 */
import type { AiError, AiImage, AiProvider } from "@/integrations/ai/types";
import {
  TEMPLATE_ANALYSIS_PROMPT,
  TEMPLATE_ANALYSIS_SCHEMA_NAME,
} from "./analysis-prompt";
import { FALLBACK_TEMPLATE, type TemplateDefinition } from "./definition";
import { validateModelOutput } from "./definition-repair";
import { TEMPLATE_DEFINITION_JSON_SCHEMA } from "./definition-schema";
import { validateTemplateDefinition } from "./definition-validate";
import { detectImageMime } from "./image-signature";

/** Same values as the check constraint on `template_analysis_runs.failure_code`. */
export type AnalysisFailureCode =
  | "not_configured"
  | "unsupported_type"
  | "rate_limited"
  | "provider_unavailable"
  | "provider_error"
  | "invalid_output"
  | "timeout"
  | "image_unavailable";

export type AnalysisOutcome =
  | {
      kind: "analysed";
      definition: TemplateDefinition;
      /** Keys of elements the vendor must confirm before approving. */
      flaggedKeys: string[];
      model: string;
    }
  | {
      kind: "fallback";
      failureCode: AnalysisFailureCode;
      /** True when the same sample may succeed if analysed again later. */
      retryable: boolean;
      /** A fresh copy of the standard template. */
      definition: TemplateDefinition;
    };

/** The standard template and the reason it is being used. */
export function fallbackOutcome(
  failureCode: AnalysisFailureCode,
  retryable: boolean,
): AnalysisOutcome {
  return {
    kind: "fallback",
    failureCode,
    retryable,
    definition: structuredClone(FALLBACK_TEMPLATE),
  };
}

/** Maps an adapter error to the failure code stored with the run. */
export function failureCodeFor(error: AiError): AnalysisFailureCode {
  switch (error.code) {
    case "not_configured":
      return "not_configured";
    case "unsupported_image":
    case "image_too_large":
      return "unsupported_type";
    case "rate_limited":
      return "rate_limited";
    case "timeout":
      return "timeout";
    case "provider_error":
      return error.retryable ? "provider_unavailable" : "provider_error";
    case "empty_response":
    case "invalid_json":
    case "schema_mismatch":
      return "invalid_output";
  }
}

export type PreparedImage =
  | { ok: true; image: AiImage }
  | { ok: false; failureCode: "unsupported_type" };

/**
 * The image to send to the provider, judged by its real bytes. JPEG, PNG and WebP are
 * accepted. HEIC is not converted yet (that needs a decoder dependency, which is a
 * separate approved task), so it is reported as unsupported instead of being guessed.
 */
export function prepareSampleImage(bytes: Uint8Array): PreparedImage {
  const mime = detectImageMime(bytes);
  if (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp") {
    return { ok: true, image: { mimeType: mime, bytes } };
  }
  return { ok: false, failureCode: "unsupported_type" };
}

/**
 * Writes why an analysis failed so a bad run can be diagnosed from the logs. It holds the
 * adapter error code and the validator's field-level issues only. Issues name fields and
 * problems, never the offending values (see ValidationResult), and nothing from the image
 * or the model's text is included.
 */
function logAnalysisFailure(error: AiError): void {
  console.error(
    JSON.stringify({
      event: "template_analysis_failed",
      aiCode: error.code,
      retryable: error.retryable,
      issues: (error.issues ?? []).slice(0, 10).map((issue) => issue.slice(0, 160)),
    }),
  );
}

/** One attempt to analyse a sample. Never throws; never returns unvalidated data. */
export async function analyseSampleImage(
  provider: AiProvider,
  image: AiImage,
): Promise<AnalysisOutcome> {
  let result;
  try {
    result = await provider.extractStructured<TemplateDefinition>({
      prompt: TEMPLATE_ANALYSIS_PROMPT,
      image,
      schemaName: TEMPLATE_ANALYSIS_SCHEMA_NAME,
      jsonSchema: TEMPLATE_DEFINITION_JSON_SCHEMA,
      validate: validateModelOutput,
    });
  } catch {
    // A provider should return a typed failure, not throw. Treat a throw as temporary.
    return fallbackOutcome("provider_error", true);
  }

  if (!result.ok) {
    logAnalysisFailure(result.error);
    return fallbackOutcome(failureCodeFor(result.error), result.error.retryable);
  }

  // Validate again so that nothing reaches storage without passing the validator.
  const checked = validateTemplateDefinition(result.value);
  if (!checked.ok) return fallbackOutcome("invalid_output", true);

  return {
    kind: "analysed",
    definition: checked.definition,
    flaggedKeys: checked.flaggedKeys,
    model: result.model,
  };
}
