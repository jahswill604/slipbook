import { describe, expect, it } from "vitest";
import {
  MAX_LOGO_BYTES,
  checkLogoFile,
  isLogoMime,
  isOwnLogoPath,
  parseLogoPath,
  resolveLogoMime,
} from "./logo-rules";

const VENDOR = "0b7c1f0e-6f43-4c0e-9a55-3f2f6a1d9c11";
const LOGO = "7d4f2c1a-1b2c-4d3e-8f90-123456789abc";

describe("isLogoMime", () => {
  it("accepts JPEG, PNG and WebP only", () => {
    expect(isLogoMime("image/jpeg")).toBe(true);
    expect(isLogoMime("image/png")).toBe(true);
    expect(isLogoMime("image/webp")).toBe(true);
    expect(isLogoMime("image/svg+xml")).toBe(false);
    expect(isLogoMime("image/heic")).toBe(false);
    expect(isLogoMime("application/pdf")).toBe(false);
    expect(isLogoMime(undefined)).toBe(false);
  });
});

describe("resolveLogoMime", () => {
  it("uses the reported type", () => {
    expect(resolveLogoMime("image/png", "logo.png")).toBe("image/png");
    expect(resolveLogoMime("IMAGE/JPG", "logo")).toBe("image/jpeg");
  });

  it("falls back to the extension when the browser reports no type", () => {
    expect(resolveLogoMime("", "Logo.JPEG")).toBe("image/jpeg");
    expect(resolveLogoMime("application/octet-stream", "logo.webp")).toBe("image/webp");
  });

  it("refuses SVG, HEIC and unknown files", () => {
    expect(resolveLogoMime("image/svg+xml", "logo.svg")).toBeNull();
    expect(resolveLogoMime("", "logo.heic")).toBeNull();
    expect(resolveLogoMime("", "logo.svg")).toBeNull();
    expect(resolveLogoMime("", "logo")).toBeNull();
  });
});

describe("checkLogoFile", () => {
  it("accepts a normal logo", () => {
    expect(checkLogoFile({ type: "image/png", name: "logo.png", size: 50_000 })).toEqual({
      ok: true,
      mime: "image/png",
    });
  });

  it("accepts a file exactly at the limit and refuses one byte over", () => {
    expect(checkLogoFile({ type: "image/png", name: "a.png", size: MAX_LOGO_BYTES }).ok).toBe(true);
    const over = checkLogoFile({ type: "image/png", name: "a.png", size: MAX_LOGO_BYTES + 1 });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.message).toMatch(/2 MB/);
  });

  it("refuses an empty file and a wrong type", () => {
    expect(checkLogoFile({ type: "image/png", name: "a.png", size: 0 }).ok).toBe(false);
    expect(checkLogoFile({ type: "image/svg+xml", name: "a.svg", size: 100 }).ok).toBe(false);
  });
});

describe("parseLogoPath and isOwnLogoPath", () => {
  it("reads a well-formed path", () => {
    expect(parseLogoPath(`${VENDOR}/logo/${LOGO}.png`)).toEqual({
      vendorId: VENDOR,
      mime: "image/png",
    });
    expect(parseLogoPath(`${VENDOR}/logo/${LOGO}.jpg`)?.mime).toBe("image/jpeg");
    expect(parseLogoPath(`${VENDOR}/logo/${LOGO}.webp`)?.mime).toBe("image/webp");
  });

  it.each([
    ["another folder", `${VENDOR}/template-samples/${LOGO}.png`],
    ["traversal", `${VENDOR}/logo/../${LOGO}.png`],
    ["an extra segment", `${VENDOR}/logo/x/${LOGO}.png`],
    ["a bad extension", `${VENDOR}/logo/${LOGO}.svg`],
    ["a short id", `${VENDOR}/logo/abc.png`],
    ["no vendor", `/logo/${LOGO}.png`],
    ["a trailing newline", `${VENDOR}/logo/${LOGO}.png\n`],
    ["not text", 42],
  ])("rejects %s", (_label, path) => {
    expect(parseLogoPath(path)).toBeNull();
  });

  it("accepts only the caller's own vendor folder", () => {
    const path = `${VENDOR}/logo/${LOGO}.png`;
    expect(isOwnLogoPath(path, VENDOR)).toBe(true);
    expect(isOwnLogoPath(path, VENDOR.toUpperCase())).toBe(true);
    expect(isOwnLogoPath(path, "11111111-1111-4111-8111-111111111111")).toBe(false);
  });
});
