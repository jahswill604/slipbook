import { describe, expect, it } from "vitest";
import {
  MAX_SAMPLE_BYTES,
  checkSampleFile,
  formatBytes,
  isSampleMime,
  resolveSampleMime,
} from "./sample-rules";

describe("resolveSampleMime", () => {
  it("accepts the four allowed image types", () => {
    expect(resolveSampleMime("image/jpeg", "a.jpg")).toBe("image/jpeg");
    expect(resolveSampleMime("image/png", "a.png")).toBe("image/png");
    expect(resolveSampleMime("image/webp", "a.webp")).toBe("image/webp");
    expect(resolveSampleMime("image/heic", "a.heic")).toBe("image/heic");
  });

  it("treats image/jpg as JPEG and ignores case and spaces", () => {
    expect(resolveSampleMime("image/jpg", "a.jpg")).toBe("image/jpeg");
    expect(resolveSampleMime(" IMAGE/PNG ", "a.png")).toBe("image/png");
  });

  it("falls back to the extension only when the browser gives no useful type", () => {
    expect(resolveSampleMime("", "IMG_1234.HEIC")).toBe("image/heic");
    expect(resolveSampleMime("application/octet-stream", "scan.jpeg")).toBe("image/jpeg");
    expect(resolveSampleMime("application/pdf", "scan.png")).toBeNull();
  });

  it("rejects other types, including HEIF and PDF", () => {
    expect(resolveSampleMime("image/heif", "a.heif")).toBeNull();
    expect(resolveSampleMime("application/pdf", "a.pdf")).toBeNull();
    expect(resolveSampleMime("", "notes.txt")).toBeNull();
    expect(resolveSampleMime("", "no-extension")).toBeNull();
  });
});

describe("isSampleMime", () => {
  it("only accepts the exact allowed strings", () => {
    expect(isSampleMime("image/png")).toBe(true);
    expect(isSampleMime("image/gif")).toBe(false);
    expect(isSampleMime(undefined)).toBe(false);
    expect(isSampleMime(42)).toBe(false);
  });
});

describe("checkSampleFile", () => {
  it("accepts a normal photo", () => {
    expect(checkSampleFile({ type: "image/jpeg", name: "r.jpg", size: 2_000_000 })).toEqual({
      ok: true,
      mime: "image/jpeg",
    });
  });

  it("accepts a file of exactly the maximum size", () => {
    expect(
      checkSampleFile({ type: "image/png", name: "r.png", size: MAX_SAMPLE_BYTES }).ok,
    ).toBe(true);
  });

  it("rejects a file one byte over the maximum", () => {
    const result = checkSampleFile({
      type: "image/png",
      name: "r.png",
      size: MAX_SAMPLE_BYTES + 1,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/10 MB/);
  });

  it("rejects an empty file", () => {
    const result = checkSampleFile({ type: "image/png", name: "r.png", size: 0 });
    expect(result.ok).toBe(false);
  });

  it("rejects an unsupported type", () => {
    const result = checkSampleFile({ type: "application/pdf", name: "r.pdf", size: 1000 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/JPEG, PNG, WebP or HEIC/);
  });
});

describe("formatBytes", () => {
  it("formats kilobytes and megabytes", () => {
    expect(formatBytes(310 * 1024)).toBe("310 KB");
    expect(formatBytes(2.4 * 1024 * 1024)).toBe("2.4 MB");
    expect(formatBytes(10)).toBe("1 KB");
  });
});
