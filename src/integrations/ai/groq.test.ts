import { describe, expect, it, vi } from "vitest";
import { createGroqProvider, MAX_IMAGE_BYTES } from "./groq";
import type { StructuredRequest } from "./types";

const KEY = "gsk_test_key_value_123";
type Out = { total: number | null };

const request: StructuredRequest<Out> = {
  prompt: "Extract the total. Use null if not visible.",
  image: { mimeType: "image/png", bytes: new Uint8Array([1, 2, 3]) },
  schemaName: "invoice_total",
  jsonSchema: { type: "object" },
  validate: (data) => {
    const total = (data as { total?: unknown } | null)?.total;
    return total === null || typeof total === "number"
      ? { ok: true, value: { total } }
      : { ok: false, issues: ["total must be a number or null"] };
  },
};

function reply(content: unknown, init: ResponseInit = {}) {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 2100, completion_tokens: 12 },
    }),
    { status: 200, ...init },
  );
}

function provider(fetchImpl: typeof fetch, timeoutMs?: number) {
  return createGroqProvider({
    apiKey: KEY,
    model: "qwen/qwen3.8-27b",
    fetchImpl,
    timeoutMs,
  });
}

describe("createGroqProvider.extractStructured", () => {
  it("returns validated data and usage on success", async () => {
    const fetchImpl = vi.fn(async () => reply('{"total": 289000}'));
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    expect(result).toEqual({
      ok: true,
      value: { total: 289000 },
      model: "qwen/qwen3.8-27b",
      usage: { inputTokens: 2100, outputTokens: 12 },
    });
  });

  it("sends the key as a header, the image as a data URL, and the schema", async () => {
    const fetchImpl = vi.fn(async () => reply('{"total": null}'));
    await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("qwen/qwen3.8-27b");
    expect(body.temperature).toBe(0);
    expect(body.reasoning_effort).toBe("none");
    expect(body.response_format.json_schema.name).toBe("invoice_total");
    expect(body.messages[0].content[1].image_url.url).toMatch(
      /^data:image\/png;base64,AQID$/,
    );
    expect(init.body as string).not.toContain(KEY);
  });

  it("rejects unsupported image types without calling the provider", async () => {
    const fetchImpl = vi.fn();
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured({
      ...request,
      image: { mimeType: "image/heic", bytes: new Uint8Array([1]) },
    });
    expect(result).toMatchObject({ ok: false, error: { code: "unsupported_image", retryable: false } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("rejects empty and oversized images without calling the provider", async () => {
    const fetchImpl = vi.fn();
    const p = provider(fetchImpl as unknown as typeof fetch);
    for (const bytes of [new Uint8Array(0), new Uint8Array(MAX_IMAGE_BYTES + 1)]) {
      const result = await p.extractStructured({ ...request, image: { mimeType: "image/png", bytes } });
      expect(result).toMatchObject({ ok: false, error: { code: "image_too_large" } });
    }
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("maps 429 to a retryable rate_limited error with retry-after", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 429, headers: { "retry-after": "12" } }));
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "rate_limited", retryable: true, retryAfterSeconds: 12 },
    });
  });

  it("treats 5xx as retryable and other 4xx as not retryable", async () => {
    const make = (status: number) =>
      provider(vi.fn(async () => new Response("{}", { status })) as unknown as typeof fetch).extractStructured(request);
    expect(await make(503)).toMatchObject({ ok: false, error: { code: "provider_error", retryable: true } });
    expect(await make(400)).toMatchObject({ ok: false, error: { code: "provider_error", retryable: false } });
    expect(await make(401)).toMatchObject({ ok: false, error: { code: "provider_error", retryable: false } });
  });

  it("reports a network failure as retryable provider_error", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    expect(result).toMatchObject({ ok: false, error: { code: "provider_error", retryable: true } });
  });

  it("times out when the provider does not answer", async () => {
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            const error = new Error("aborted");
            error.name = "AbortError";
            reject(error);
          });
        }),
    );
    const result = await provider(fetchImpl as unknown as typeof fetch, 20).extractStructured(request);
    expect(result).toMatchObject({ ok: false, error: { code: "timeout", retryable: true } });
  });

  it("reports empty content", async () => {
    for (const content of ["", "   ", null, undefined]) {
      const fetchImpl = vi.fn(async () => reply(content));
      const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
      expect(result).toMatchObject({ ok: false, error: { code: "empty_response" } });
    }
  });

  it("reports invalid JSON without echoing the model output", async () => {
    const fetchImpl = vi.fn(async () => reply("Customer: Chinedu Okafor, not json"));
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_json" } });
    expect(JSON.stringify(result)).not.toContain("Chinedu");
  });

  it("reports schema mismatch with the validator's issues", async () => {
    const fetchImpl = vi.fn(async () => reply('{"total": "289000"}'));
    const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
    expect(result).toEqual({
      ok: false,
      error: {
        code: "schema_mismatch",
        message: "The AI output did not match the expected structure.",
        retryable: true,
        issues: ["total must be a number or null"],
      },
    });
  });

  it("never includes the API key in any failure", async () => {
    const statuses = [400, 401, 429, 500];
    for (const status of statuses) {
      const fetchImpl = vi.fn(async () => new Response(`bad key ${KEY}`, { status }));
      const result = await provider(fetchImpl as unknown as typeof fetch).extractStructured(request);
      expect(JSON.stringify(result)).not.toContain(KEY);
    }
  });
});
