/**
 * Plain-language wording for each reason an analysis can fail. The codes are stored with
 * the run; the vendor only ever sees these sentences, never the code or any provider detail.
 */
import type { AnalysisFailureCode } from "./analysis";

const MESSAGES: Record<AnalysisFailureCode, string> = {
  not_configured:
    "Automatic analysis is not switched on yet, so we are showing a standard layout instead.",
  unsupported_type:
    "This photo could not be read automatically. Upload a JPEG or PNG photo of your invoice instead. A standard layout is shown for now.",
  rate_limited:
    "The analysis service is busy right now. Wait a minute and try again. A standard layout is shown for now.",
  provider_unavailable:
    "The analysis service is not responding at the moment. Try again shortly. A standard layout is shown for now.",
  provider_error:
    "The analysis service could not process this photo. A standard layout is shown for now.",
  invalid_output:
    "We could not read this layout reliably, so nothing from it was kept. Try again with a clearer, flatter photo. A standard layout is shown for now.",
  timeout:
    "The analysis took too long. Try again. A standard layout is shown for now.",
  image_unavailable:
    "We could not open the stored photo. Try again, or upload the sample again. A standard layout is shown for now.",
};

export function isAnalysisFailureCode(value: unknown): value is AnalysisFailureCode {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MESSAGES, value);
}

export function failureMessage(code: AnalysisFailureCode): string {
  return MESSAGES[code];
}

/** Failures where trying the same photo again cannot help. */
export function isRetryableFailure(code: AnalysisFailureCode): boolean {
  return code !== "not_configured" && code !== "unsupported_type";
}
