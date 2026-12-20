import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  };
  log.child.mockReturnValue(log);
  return {
    log,
    rpc: vi.fn(),
    createSignedUploadUrl: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
    requireUserId: vi.fn(async () => "user_1"),
    getCurrentMembership: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: h.requireUserId }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({
  getCurrentMembership: h.getCurrentMembership,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: h.rpc,
    storage: {
      from: () => ({
        createSignedUploadUrl: h.createSignedUploadUrl,
        download: h.download,
        remove: h.remove,
      }),
    },
  }),
}));

import {
  beginLogoUploadAction,
  completeLogoUploadAction,
  removeLogoAction,
} from "./logo-actions";

const VENDOR = "0b7c1f0e-6f43-4c0e-9a55-3f2f6a1d9c11";
const OTHER_VENDOR = "11111111-1111-4111-8111-111111111111";
const LOGO_ID = "7d4f2c1a-1b2c-4d3e-8f90-123456789abc";
const OLD_ID = "9e8d7c6b-5a4f-4e3d-8c2b-1a0f9e8d7c6b";
const PATH = `${VENDOR}/logo/${LOGO_ID}.jpg`;
const OLD_PATH = `${VENDOR}/logo/${OLD_ID}.png`;

/** A stand-in for a downloaded file: just the parts the action uses. */
function fakeFile(bytes: number[], size = 5000) {
  const padded = new Uint8Array(32);
  padded.set(bytes);
  return { size, slice: () => ({ arrayBuffer: async () => padded.buffer }) };
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
const HTML = Array.from("<html><script>x").map((c) => c.charCodeAt(0));

function rpcNames() {
  return h.rpc.mock.calls.map((call) => call[0]);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.log.child.mockReturnValue(h.log);
  h.requireUserId.mockResolvedValue("user_1");
  h.getCurrentMembership.mockResolvedValue({
    vendorId: VENDOR,
    role: "owner",
    vendorName: "TecFone",
  });
  h.rpc.mockResolvedValue({ data: null, error: null });
  h.createSignedUploadUrl.mockResolvedValue({
    data: { token: "tok_1", signedUrl: "https://example.test/u", path: PATH },
    error: null,
  });
  h.download.mockResolvedValue({ data: fakeFile(JPEG), error: null });
  h.remove.mockResolvedValue({ data: [], error: null });
});

describe("beginLogoUploadAction", () => {
  beforeEach(() => {
    h.rpc.mockResolvedValue({ data: PATH, error: null });
  });

  it("asks for a path for the caller's own vendor and returns an upload token", async () => {
    const result = await beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(h.rpc).toHaveBeenCalledWith("begin_vendor_logo_upload", {
      p_vendor_id: VENDOR,
      p_mime_type: "image/jpeg",
      p_size_bytes: 4000,
    });
    expect(h.createSignedUploadUrl).toHaveBeenCalledWith(PATH);
    expect(result).toEqual({ ok: true, path: PATH, token: "tok_1" });
  });

  it("ignores a vendor id sent along with the file details", async () => {
    await beginLogoUploadAction({
      mimeType: "image/jpeg",
      sizeBytes: 4000,
      vendorId: "someone-elses-vendor",
    } as never);
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });

  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(
      beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 }),
    ).rejects.toThrow("REDIRECT:/sign-in");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(
      beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 }),
    ).rejects.toThrow("REDIRECT:/onboarding");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff without calling the database", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: VENDOR, role: "staff", vendorName: null });
    const result = await beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/owner/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["an SVG", { mimeType: "image/svg+xml", sizeBytes: 4000 }],
    ["a HEIC photo", { mimeType: "image/heic", sizeBytes: 4000 }],
    ["an empty file", { mimeType: "image/png", sizeBytes: 0 }],
    ["a file over 2 MB", { mimeType: "image/png", sizeBytes: 2 * 1024 * 1024 + 1 }],
    ["a fractional size", { mimeType: "image/png", sizeBytes: 1.5 }],
    ["a size sent as text", { mimeType: "image/png", sizeBytes: "4000" }],
    ["no details at all", undefined],
  ])("rejects %s before the database sees it", async (_label, input) => {
    const result = await beginLogoUploadAction(input as never);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["55000", /suspended/i],
    ["42501", /owner/i],
    ["28000", /session/i],
  ])("explains database error %s in plain words", async (code, expected) => {
    h.rpc.mockResolvedValue({ data: null, error: { code, message: "internal detail" } });
    const result = await beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(expected);
      expect(result.message).not.toContain("internal detail");
    }
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("does not trust a path outside the caller's own logo folder", async () => {
    h.rpc.mockResolvedValue({ data: `${OTHER_VENDOR}/logo/${LOGO_ID}.jpg`, error: null });
    const result = await beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("shows a generic message when no upload URL can be made", async () => {
    h.createSignedUploadUrl.mockResolvedValue({ data: null, error: { message: "nope" } });
    const result = await beginLogoUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result).toEqual({ ok: false, message: "Something went wrong. Please try again." });
  });
});

describe("completeLogoUploadAction", () => {
  it("records a file whose real bytes match its type", async () => {
    const result = await completeLogoUploadAction(PATH);
    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenCalledWith("set_vendor_logo", {
      p_vendor_id: VENDOR,
      p_storage_path: PATH,
      p_mime_type: "image/jpeg",
    });
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("deletes the previous logo file after a replacement", async () => {
    h.rpc.mockResolvedValue({ data: OLD_PATH, error: null });
    const result = await completeLogoUploadAction(PATH);
    expect(result).toEqual({ ok: true });
    expect(h.remove).toHaveBeenCalledWith([OLD_PATH]);
    expect(h.remove).not.toHaveBeenCalledWith([PATH]);
  });

  it("never deletes a returned path that is not in the caller's own folder", async () => {
    h.rpc.mockResolvedValue({ data: `${OTHER_VENDOR}/logo/${OLD_ID}.png`, error: null });
    await completeLogoUploadAction(PATH);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("rejects and deletes a web page or script renamed to an image", async () => {
    h.download.mockResolvedValue({ data: fakeFile(HTML), error: null });
    const result = await completeLogoUploadAction(PATH);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("rejects and deletes a real image whose type does not match its file name", async () => {
    const result = await completeLogoUploadAction(`${VENDOR}/logo/${LOGO_ID}.png`);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledWith([`${VENDOR}/logo/${LOGO_ID}.png`]);
  });

  it("rejects and deletes a file larger than the limit even if the bytes look right", async () => {
    h.download.mockResolvedValue({ data: fakeFile(JPEG, 2 * 1024 * 1024 + 1), error: null });
    const result = await completeLogoUploadAction(PATH);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/2 MB/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("reports an upload that never arrived, without deleting anything", async () => {
    h.download.mockResolvedValue({ data: null, error: { message: "not found" } });
    const result = await completeLogoUploadAction(PATH);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });

  it.each([
    ["another vendor's folder", `${OTHER_VENDOR}/logo/${LOGO_ID}.jpg`],
    ["a traversal path", `${VENDOR}/logo/../${LOGO_ID}.jpg`],
    ["a sample path", `${VENDOR}/template-samples/${LOGO_ID}.jpg`],
    ["text that is not a path", "1; drop table vendors"],
    ["nothing", undefined],
  ])("refuses %s without any download", async (_label, path) => {
    const result = await completeLogoUploadAction(path as never);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: VENDOR, role: "staff", vendorName: null });
    const result = await completeLogoUploadAction(PATH);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("deletes the new file and explains when the database refuses it", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "vendor is suspended" } });
    const result = await completeLogoUploadAction(PATH);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/suspended/i);
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });
});

describe("removeLogoAction", () => {
  it("clears the logo, then deletes its file", async () => {
    h.rpc.mockResolvedValue({ data: OLD_PATH, error: null });
    const result = await removeLogoAction();
    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenCalledWith("remove_vendor_logo", { p_vendor_id: VENDOR });
    expect(h.remove).toHaveBeenCalledWith([OLD_PATH]);
  });

  it("deletes nothing when there was no logo", async () => {
    h.rpc.mockResolvedValue({ data: null, error: null });
    const result = await removeLogoAction();
    expect(result).toEqual({ ok: true });
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("still succeeds, and logs, when the file could not be deleted", async () => {
    h.rpc.mockResolvedValue({ data: OLD_PATH, error: null });
    h.remove.mockResolvedValue({ data: null, error: { message: "storage down" } });
    const result = await removeLogoAction();
    expect(result).toEqual({ ok: true });
    expect(h.log.warn).toHaveBeenCalled();
  });

  it("does not delete anything when the database refuses", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "only the owner" } });
    const result = await removeLogoAction();
    expect(result.ok).toBe(false);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("refuses staff", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: VENDOR, role: "staff", vendorName: null });
    const result = await removeLogoAction();
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("logging", () => {
  it("keeps file paths out of the logs", async () => {
    h.download.mockResolvedValue({ data: fakeFile(HTML), error: null });
    await completeLogoUploadAction(PATH);
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    expect(logged).not.toContain("/logo/");
    expect(logged).not.toContain(LOGO_ID);
  });
});
