import type { AnalysisFailureCode } from "@/lib/templates/analysis";
import type { TemplateDefinition } from "@/lib/templates/definition";

/**
 * Result of analysing a sample. `ai` means the AI's definition passed the validator.
 * `fallback` means the standard template is returned instead, with the reason; the
 * vendor can still edit it. `runId` is null when no run was recorded (the AI provider
 * is not configured, so nothing was attempted).
 */
export type AnalyseSampleResult =
  | { ok: false; message: string }
  | {
      ok: true;
      source: "ai";
      runId: string;
      definition: TemplateDefinition;
      flaggedKeys: string[];
    }
  | {
      ok: true;
      source: "fallback";
      runId: string | null;
      failureCode: AnalysisFailureCode;
      retryable: boolean;
      definition: TemplateDefinition;
    };
