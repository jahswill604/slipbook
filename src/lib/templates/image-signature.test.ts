import { describe, expect, it } from "vitest";
import { detectImageMime } from "./image-signature";

function bytes(...values: Array<number | string>): Uint8Array {
  const out: number[] = [];
  for (const value of values) {
    if (typeof value === "number") out.push(value);
    else for (const char of value) out.push(char.charCodeAt(0));
  }
  while (out.length < 16) out.push(0);
  return new Uint8Array(out);
}

describe("detectImageMime", () => {
  it("recognises JPEG", () => {
    expect(detectImageMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
  });

  it("recognises PNG", () => {
    expect(detectImageMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
  });

  it("recognises WebP", () => {
    expect(detectImageMime(bytes("RIFF", 0, 0, 0, 0, "WEBP"))).toBe("image/webp");
  });

  it("recognises HEIC brands", () => {
    expect(detectImageMime(bytes(0, 0, 0, 24, "ftyp", "heic"))).toBe("image/heic");
    expect(detectImageMime(bytes(0, 0, 0, 24, "ftyp", "mif1"))).toBe("image/heic");
  });

  it("does not accept other ISO media such as MP4 video", () => {
    expect(detectImageMime(bytes(0, 0, 0, 24, "ftyp", "isom"))).toBeNull();
  });

  it("does not accept a RIFF file that is not WebP", () => {
    expect(detectImageMime(bytes("RIFF", 0, 0, 0, 0, "WAVE"))).toBeNull();
  });

  it("rejects a PDF, plain text and an HTML page renamed to an image", () => {
    expect(detectImageMime(bytes("%PDF-1.7\n"))).toBeNull();
    expect(detectImageMime(bytes("hello world, this is text"))).toBeNull();
    expect(detectImageMime(bytes("<html><script>alert(1)</script>"))).toBeNull();
  });

  it("rejects a file that is too short to identify", () => {
    expect(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
    expect(detectImageMime(new Uint8Array([]))).toBeNull();
  });
});
