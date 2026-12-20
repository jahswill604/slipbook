"use server";

import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { detectImageMime } from "@/lib/templates/image-signature";
import {
  LOGO_BUCKET,
  MAX_LOGO_BYTES,
  isLogoMime,
  isOwnLogoPath,
  parseLogoPath,
} from "@/lib/templates/logo-rules";
import { getCurrentMembership } from "@/lib/vendors/membership";
import type { BeginLogoResult, LogoActionResult } from "./state";

/*
 * Server actions for the business logo.
 *
 * The browser uploads the file straight to the private vendor-logos bucket
 * through a signed URL, so these actions never receive the file itself:
 *   begin     checks the caller owns a business and asks the database for a
 *             storage path, then makes a signed upload URL;
 *   complete  reads the stored file back, checks its REAL bytes, then records
 *             it as the logo and deletes the previous logo file;
 *   remove    clears the logo and deletes its file.
 * The vendor id always comes from the caller's own membership, never from the
 * browser, and the path sent back by the browser must be inside the caller's
 * own vendor folder. The database enforces ownership and suspension again.
 */

type Log = ReturnType<typeof getLogger>;
type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

const GENERIC = "Something went wrong. Please try again.";
const INVALID_FILE = "Choose a logo in JPEG, PNG or WebP format, up to 2 MB.";
const NOT_FOUND = "We could not find that upload. Please try again.";
const OWNER_ONLY = "Only the business owner can change the logo.";

function fail(message: string): { ok: false; message: string } {
  return { ok: false, message };
}

/** Plain-language message for a database error code. Internal detail is never shown. */
function messageForDbError(code: string | undefined): string {
  switch (code) {
    case "28000":
      return "Your session could not be verified. Sign out, sign in again and retry.";
    case "42501":
      return OWNER_ONLY;
    case "55000":
      return "Your business is suspended, so the logo cannot be changed right now.";
    case "22023":
      return INVALID_FILE;
    default:
      return GENERIC;
  }
}

/** The caller's business, provided they own it. A user with no business goes to onboarding. */
async function loadOwner(
  userId: string,
  log: Log,
): Promise<{ ok: true; vendorId: string } | { ok: false; message: string }> {
  let membership;
  try {
    membership = await getCurrentMembership(userId);
  } catch (error) {
    log.error("membership lookup failed", { error });
    return fail("We could not check your account. Please try again.");
  }
  if (!membership) redirect(ROUTES.onboarding);
  if (membership.role !== "owner") return fail(OWNER_ONLY);
  return { ok: true, vendorId: membership.vendorId };
}

/** Deletes a stored file. A failure is logged, never shown. */
async function removeFile(supabase: Supabase, path: string, log: Log) {
  try {
    const { error } = await supabase.storage.from(LOGO_BUCKET).remove([path]);
    if (error) log.warn("could not delete a logo file");
  } catch {
    log.warn("could not delete a logo file");
  }
}

/** Step 1: ask for a storage path and a signed upload URL for the browser. */
export async function beginLogoUploadAction(input: {
  mimeType: string;
  sizeBytes: number;
}): Promise<BeginLogoResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "beginLogoUpload", userId });

  const mimeType = input?.mimeType;
  const sizeBytes = input?.sizeBytes;
  if (
    !isLogoMime(mimeType) ||
    typeof sizeBytes !== "number" ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 1 ||
    sizeBytes > MAX_LOGO_BYTES
  ) {
    return fail(INVALID_FILE);
  }

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("begin_vendor_logo_upload", {
    p_vendor_id: owner.vendorId,
    p_mime_type: mimeType,
    p_size_bytes: sizeBytes,
  });
  if (error) {
    log.warn("begin_vendor_logo_upload failed", { code: error.code });
    return fail(messageForDbError(error.code));
  }
  const path = data;
  if (typeof path !== "string" || !isOwnLogoPath(path, owner.vendorId)) {
    log.error("begin_vendor_logo_upload returned an unexpected path");
    return fail(GENERIC);
  }

  const signed = await supabase.storage.from(LOGO_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data?.token) {
    log.error("could not create a signed upload URL for a logo");
    return fail(GENERIC);
  }
  return { ok: true, path, token: signed.data.token };
}

/** Step 2: check the stored file's real bytes, then record it as the logo. */
export async function completeLogoUploadAction(path: string): Promise<LogoActionResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "completeLogoUpload", userId });

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;
  // The path comes from the browser: it must be in the caller's own logo folder.
  const parsed = isOwnLogoPath(path, owner.vendorId) ? parseLogoPath(path) : null;
  if (!parsed) return fail(NOT_FOUND);

  const supabase = await createSupabaseServerClient();
  const { data: blob, error: downloadError } = await supabase.storage
    .from(LOGO_BUCKET)
    .download(path);
  if (downloadError || !blob) {
    return fail("The upload did not finish. Please try again.");
  }

  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  const tooBig = blob.size > MAX_LOGO_BYTES || blob.size < 1;
  const detected = detectImageMime(head);
  // The real content must be a logo type AND match the type in the file name.
  if (tooBig || !isLogoMime(detected) || detected !== parsed.mime) {
    log.warn("logo failed the file check", { tooBig });
    await removeFile(supabase, path, log);
    return fail(
      tooBig
        ? "That file is larger than 2 MB. Choose a smaller logo."
        : "That file is not a valid logo. Choose a JPEG, PNG or WebP image.",
    );
  }

  const { data, error } = await supabase.rpc("set_vendor_logo", {
    p_vendor_id: owner.vendorId,
    p_storage_path: path,
    p_mime_type: detected,
  });
  if (error) {
    log.warn("set_vendor_logo failed", { code: error.code });
    await removeFile(supabase, path, log);
    return fail(messageForDbError(error.code));
  }

  // The database hands back the logo this one replaced, so its file can go.
  if (typeof data === "string" && data !== path && isOwnLogoPath(data, owner.vendorId)) {
    await removeFile(supabase, data, log);
  }
  log.info("logo saved");
  return { ok: true };
}

/** Clears the logo, then deletes its file. */
export async function removeLogoAction(): Promise<LogoActionResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "removeLogo", userId });

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("remove_vendor_logo", {
    p_vendor_id: owner.vendorId,
  });
  if (error) {
    log.warn("remove_vendor_logo failed", { code: error.code });
    return fail(messageForDbError(error.code));
  }
  if (typeof data === "string" && isOwnLogoPath(data, owner.vendorId)) {
    await removeFile(supabase, data, log);
  }
  log.info("logo removed");
  return { ok: true };
}
