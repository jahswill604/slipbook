import { parseAiConfig, type AiConfig } from "./config";
import { createGroqProvider } from "./groq";
import { aiFailure, type AiProvider, type AiResult } from "./types";

export * from "./types";
export { parseAiConfig, DEFAULT_GROQ_MODEL } from "./config";

/**
 * The configured AI provider, or a `not_configured` failure when no key is set.
 * Server-side only. Business code calls this, never a vendor module directly.
 */
export function createAiProvider(
  config: AiConfig = parseAiConfig(),
): AiResult<AiProvider> {
  if (!config.groqApiKey) {
    return aiFailure({
      code: "not_configured",
      message: "No AI provider is configured (GROQ_API_KEY is not set).",
      retryable: false,
    });
  }
  return {
    ok: true,
    model: config.groqModel,
    value: createGroqProvider({
      apiKey: config.groqApiKey,
      model: config.groqModel,
    }),
  };
}
