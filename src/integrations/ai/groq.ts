/**
 * Groq implementation of AiProvider (OpenAI-compatible chat completions API).
 *
 * Server-side only: it needs the API key. Never import this from a client
 * component. Default model qwen/qwen3.8-27b (vision + JSON Schema mode).
 *
 * That model supports JSON Schema mode in non-strict mode only, so the output
 * can occasionally be schema-invalid. We therefore always run the caller's
 * `validate` and report `schema_mismatch` rather than passing bad data on.
 */
import {
  aiFailure,
  AI_IMAGE_MIME_TYPES,
  type AiError,
  type AiProvider,
  type AiResult,
  type StructuredRequest,
} from "./types";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";
/** Groq allows 20 MB per request; base64 adds a third, so cap raw bytes lower. */
export const MAX_IMAGE_BYTES = 14 * 1024 * 1024;
export const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_TOKENS = 4096;

export type GroqOptions = {
  apiKey: string;
  model: string;
  baseUrl?: string;
  timeoutMs?: number;
  /** Injectable for tests. Defaults to global fetch. */
  fetchImpl?: typeof fetch;
};

type ChatCompletion = {
  choices?: { message?: { content?: unknown } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

function fail<T>(
  code: AiError["code"],
  message: string,
  retryable: boolean,
  extra: Partial<AiError> = {},
): AiResult<T> {
  return aiFailure<T>({ code, message, retryable, ...extra });
}

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

export function createGroqProvider(options: GroqOptions): AiProvider {
  const {
    apiKey,
    model,
    baseUrl = GROQ_BASE_URL,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    fetchImpl = fetch,
  } = options;

  return {
    name: "groq",
    model,

    async extractStructured<T>(
      request: StructuredRequest<T>,
    ): Promise<AiResult<T>> {
      const { image } = request;

      if (!(AI_IMAGE_MIME_TYPES as readonly string[]).includes(image.mimeType)) {
        return fail(
          "unsupported_image",
          "Image type is not supported. Use JPEG, PNG or WebP.",
          false,
        );
      }
      if (image.bytes.byteLength === 0 || image.bytes.byteLength > MAX_IMAGE_BYTES) {
        return fail(
          "image_too_large",
          "Image is empty or larger than the 14 MB limit.",
          false,
        );
      }

      const dataUrl = `data:${image.mimeType};base64,${Buffer.from(
        image.bytes,
      ).toString("base64")}`;

      const body = {
        model,
        temperature: 0,
        max_completion_tokens: MAX_OUTPUT_TOKENS,
        // Extraction needs transcription, not reasoning. Keeps cost and latency low.
        reasoning_effort: "none",
        response_format: {
          type: "json_schema",
          json_schema: {
            name: request.schemaName,
            strict: false,
            schema: request.jsonSchema,
          },
        },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: request.prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
      };

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });
      } catch (error) {
        const aborted = error instanceof Error && error.name === "AbortError";
        return aborted
          ? fail("timeout", "The AI provider did not respond in time.", true)
          : fail("provider_error", "Could not reach the AI provider.", true);
      } finally {
        clearTimeout(timer);
      }

      // Never put the response body in a message: it may echo document content.
      if (response.status === 429) {
        return fail("rate_limited", "The AI provider rate limit was reached.", true, {
          retryAfterSeconds: parseRetryAfter(response.headers.get("retry-after")),
        });
      }
      if (response.status === 408 || response.status >= 500) {
        return fail(
          "provider_error",
          `The AI provider had a temporary problem (HTTP ${response.status}).`,
          true,
        );
      }
      if (!response.ok) {
        return fail(
          "provider_error",
          `The AI provider rejected the request (HTTP ${response.status}).`,
          false,
        );
      }

      let completion: ChatCompletion;
      try {
        completion = (await response.json()) as ChatCompletion;
      } catch {
        return fail("provider_error", "The AI provider sent an unreadable reply.", true);
      }

      const content = completion.choices?.[0]?.message?.content;
      if (typeof content !== "string" || content.trim() === "") {
        return fail("empty_response", "The AI provider returned no content.", true);
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(content);
      } catch {
        return fail("invalid_json", "The AI output was not valid JSON.", true);
      }

      const checked = request.validate(parsed);
      if (!checked.ok) {
        return fail(
          "schema_mismatch",
          "The AI output did not match the expected structure.",
          true,
          { issues: checked.issues },
        );
      }

      return {
        ok: true,
        value: checked.value,
        model,
        usage: {
          inputTokens: completion.usage?.prompt_tokens,
          outputTokens: completion.usage?.completion_tokens,
        },
      };
    },
  };
}
