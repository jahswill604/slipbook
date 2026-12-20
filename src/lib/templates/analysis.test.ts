import { describe, expect, it, vi } from "vitest";
import type {
  AiError,
  AiProvider,
  AiResult,
  StructuredRequest,
} from "@/integrations/ai/types";
import {
  TEMPLATE_ANALYSIS_PROMPT,
  TEMPLATE_ANALYSIS_SCHEMA_NAME,
} from "./analysis-prompt";
import {
  analyseSampleImage,
  failureCodeFor,
  fallbackOutcome,
  prepareSampleImage,
} from "./analysis";
import { FALLBACK_TEMPLATE, type TemplateDefinition } from "./definition";
import { TEMPLATE_DEFINITION_JSON_SCHEMA } from "./definition-schema";

type Extract = (
  request: StructuredRequest<TemplateDefinition>,
) => Promise<AiResult<TemplateDefinition>>;

const IMAGE = { mimeType: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) };

function providerWith(extract: ReturnType<typeof vi.fn<Extract>>): AiProvider {
  return {
    name: "test",
    model: "test-model",
    extractStructured: extract as unknown as AiProvider["extractStructured"],
  };
}

function aiError(overrides: Partial<AiError> = {}): AiError {
  return {
    code: "schema_mismatch",
    message: "The AI output did not match the expected structure.",
    retryable: true,
    ...overrides,
  };
}

function bytesOf(head: number[], length = 32): Uint8Array {
  const out = new Uint8Array(length);
  out.set(head);
  return out;
}

function ascii(text: string): number[] {
  return Array.from(text).map((ch) => ch.charCodeAt(0));
}

describe("failureCodeFor", () => {
  it.each([
    ["not_configured", false, "not_configured"],
    ["unsupported_image", false, "unsupported_type"],
    ["image_too_large", false, "unsupported_type"],
    ["rate_limited", true, "rate_limited"],
    ["timeout", true, "timeout"],
    ["provider_error", true, "provider_unavailable"],
    ["provider_error", false, "provider_error"],
    ["empty_response", true, "invalid_output"],
    ["invalid_json", true, "invalid_output"],
    ["schema_mismatch", true, "invalid_output"],
  ] as const)("maps %s (retryable %s) to %s", (code, retryable, expected) => {
    expect(failureCodeFor(aiError({ code, retryable }))).toBe(expected);
  });
});

describe("fallbackOutcome", () => {
  it("returns a fresh copy of the standard template, never the shared object", () => {
    const outcome = fallbackOutcome("timeout", true);
    expect(outcome.kind).toBe("fallback");
    expect(outcome.definition).toEqual(FALLBACK_TEMPLATE);
    expect(outcome.definition).not.toBe(FALLBACK_TEMPLATE);
  });
});

describe("prepareSampleImage", () => {
  it("accepts JPEG, PNG and WebP by their real bytes", () => {
    const jpeg = prepareSampleImage(bytesOf([0xff, 0xd8, 0xff, 0xe0]));
    const png = prepareSampleImage(
      bytesOf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const webp = prepareSampleImage(
      bytesOf([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]),
    );
    expect(jpeg.ok && jpeg.image.mimeType).toBe("image/jpeg");
    expect(png.ok && png.image.mimeType).toBe("image/png");
    expect(webp.ok && webp.image.mimeType).toBe("image/webp");
  });

  it("reports HEIC as unsupported instead of sending it to the provider", () => {
    const heic = prepareSampleImage(
      bytesOf([0, 0, 0, 24, ...ascii("ftyp"), ...ascii("heic")]),
    );
    expect(heic).toEqual({ ok: false, failureCode: "unsupported_type" });
  });

  it.each([
    ["a web page", bytesOf(ascii("<html><script>x"))],
    ["a file that is too short", new Uint8Array([0xff, 0xd8, 0xff])],
    ["an empty file", new Uint8Array(0)],
  ])("rejects %s", (_label, bytes) => {
    expect(prepareSampleImage(bytes)).toEqual({
      ok: false,
      failureCode: "unsupported_type",
    });
  });
});

describe("analysis prompt", () => {
  it("tells the model to describe printed layout only and never to invent", () => {
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/null/);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/written or typed in by a person/i);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/never guess or invent/i);
    expect(TEMPLATE_ANALYSIS_PROMPT).toMatch(/logo/i);
  });

  it("uses a schema name the adapter accepts", () => {
    expect(TEMPLATE_ANALYSIS_SCHEMA_NAME).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});

describe("analyseSampleImage", () => {
  it("sends the prompt, the definition schema, the image and the validator to the provider", async () => {
    const extract = vi.fn<Extract>().mockResolvedValue({
      ok: true,
      value: structuredClone(FALLBACK_TEMPLATE),
      model: "test-model",
    });
    await analyseSampleImage(providerWith(extract), IMAGE);

    const request = extract.mock.calls[0]?.[0];
    expect(request?.prompt).toBe(TEMPLATE_ANALYSIS_PROMPT);
    expect(request?.schemaName).toBe(TEMPLATE_ANALYSIS_SCHEMA_NAME);
    expect(request?.jsonSchema).toBe(TEMPLATE_DEFINITION_JSON_SCHEMA);
    expect(request?.image).toBe(IMAGE);
    expect(request?.validate(structuredClone(FALLBACK_TEMPLATE)).ok).toBe(true);
    expect(request?.validate({ documentType: "receipt" }).ok).toBe(false);
  });

  it("returns the validated definition and the model name on success", async () => {
    const extract = vi.fn<Extract>().mockResolvedValue({
      ok: true,
      value: structuredClone(FALLBACK_TEMPLATE),
      model: "test-model",
    });
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome.kind).toBe("analysed");
    if (outcome.kind === "analysed") {
      expect(outcome.model).toBe("test-model");
      expect(outcome.definition).toEqual(FALLBACK_TEMPLATE);
      expect(outcome.flaggedKeys).toEqual([]);
    }
  });

  it("lists the elements the vendor must confirm", async () => {
    const definition = structuredClone(FALLBACK_TEMPLATE);
    definition.header = definition.header.map((element, index) =>
      index === 0
        ? {
            ...element,
            provenance: { source: "inferred", confidence: 0.5, needsConfirmation: false },
          }
        : element,
    );
    const extract = vi
      .fn<Extract>()
      .mockResolvedValue({ ok: true, value: definition, model: "test-model" });
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome.kind).toBe("analysed");
    if (outcome.kind === "analysed") {
      expect(outcome.flaggedKeys).toContain("business_name");
    }
  });

  it("falls back to the standard template when the provider fails", async () => {
    const extract = vi
      .fn<Extract>()
      .mockResolvedValue({ ok: false, error: aiError({ code: "schema_mismatch" }) });
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome).toMatchObject({
      kind: "fallback",
      failureCode: "invalid_output",
      retryable: true,
    });
    expect(outcome.definition).toEqual(FALLBACK_TEMPLATE);
  });

  it("does not mark a permanent provider rejection as retryable", async () => {
    const extract = vi.fn<Extract>().mockResolvedValue({
      ok: false,
      error: aiError({ code: "provider_error", retryable: false }),
    });
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome).toMatchObject({
      kind: "fallback",
      failureCode: "provider_error",
      retryable: false,
    });
  });

  it("treats a thrown error as a temporary provider problem", async () => {
    const extract = vi.fn<Extract>().mockRejectedValue(new Error("network down"));
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome).toMatchObject({
      kind: "fallback",
      failureCode: "provider_error",
      retryable: true,
    });
  });

  it("rejects a definition that fails the second validation even if the provider says ok", async () => {
    const bad = {
      ...structuredClone(FALLBACK_TEMPLATE),
      documentType: "receipt",
    } as unknown as TemplateDefinition;
    const extract = vi
      .fn<Extract>()
      .mockResolvedValue({ ok: true, value: bad, model: "test-model" });
    const outcome = await analyseSampleImage(providerWith(extract), IMAGE);
    expect(outcome).toMatchObject({ kind: "fallback", failureCode: "invalid_output" });
    expect(outcome.definition).toEqual(FALLBACK_TEMPLATE);
  });
});
