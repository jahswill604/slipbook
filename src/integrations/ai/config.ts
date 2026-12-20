/**
 * AI provider configuration, read from the server environment.
 *
 * GROQ_API_KEY is server-only. It is optional until a feature needs AI, so the
 * app still starts without it; calling `createAiProvider` without it returns a
 * `not_configured` failure instead of throwing at import time.
 * Error messages never include the key or any other value.
 */
export const DEFAULT_GROQ_MODEL = "qwen/qwen3.8-27b";

export type AiConfig = {
  groqApiKey: string | undefined;
  groqModel: string;
};

type RawEnv = Record<string, string | undefined>;

export function parseAiConfig(raw: RawEnv = process.env): AiConfig {
  const key = raw.GROQ_API_KEY?.trim();
  const model = raw.GROQ_MODEL?.trim();
  return {
    groqApiKey: key ? key : undefined,
    groqModel: model ? model : DEFAULT_GROQ_MODEL,
  };
}
