"use server";

import { redirect } from "next/navigation";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { detectImageMime } from "@/lib/templates/image-signature";
import {
  MAX_SAMPLES_PER_VENDOR,
  MAX_SAMPLE_BYTES,
  SAMPLE_BUCKET,
  isSampleMime,
} from "@/lib/templates/sample-rules";
import { getCurrentMembership } from "@/lib/vendors/membership";
import type { BeginUploadResult, SampleActionResult } from "./types";

/*
 * Server actions for the invoice sample upload.
 *
 * The browser uploads the file straight to private storage through a signed URL,
 * so these actions never receive the file itself. What they do:
 *   begin     checks the caller owns a business and asks the database for a pending
 *             sample row, a storage path and a signed upload URL;
 *   complete  reads the stored file back and checks its REAL bytes before the
 *             sample is accepted;
 *   cancel    discards an upload that did not finish;
 *   remove    removes a live sample.
 * The vendor id always comes from the caller's own membership, never from the
 * browser. The database enforces ownership, limits and suspension again.
 */

type Log = ReturnType<typeof getLogger>;
type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type SampleRow = {
  id: string;
  vendor_id: string;
  storage_path: string;
  mime_type: string;
  status: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GENERIC = "Something went wrong. Please try again.";
const INVALID_FILE =
  "Choose a photo or scan in JPEG, PNG, WebP or HEIC format, up to 10 MB.";
const NOT_FOUND = "We could not find that upload. Please try again.";
const OWNER_ONLY = `Only the business owner can upload an ${DOCUMENT_LABEL.singular} sample.`;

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
      return "Your business is suspended, so uploads are paused.";
    case "54000":
      return `You already have ${MAX_SAMPLES_PER_VENDOR} samples. Remove one before adding another.`;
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
  if (membership.role !== "owner") {
    return fail(OWNER_ONLY);
  }
  return { ok: true, vendorId: membership.vendorId };
}

/** The caller's own vendor's sample row, or null. Row Level Security applies. */
async function loadSample(
  supabase: Supabase,
  vendorId: string,
  sampleId: string,
): Promise<SampleRow | null | "error"> {
  const { data, error } = await supabase
    .from("receipt_template_samples")
    .select("id, vendor_id, storage_path, mime_type, status")
    .eq("id", sampleId)
    .maybeSingle();
  if (error) return "error";
  const row = data as SampleRow | null;
  if (!row || row.vendor_id !== vendorId) return null;
  return row;
}

/** Deletes a stored file. A failure is logged, never shown: the row already says what it is. */
async function removeFile(supabase: Supabase, path: string, sampleId: string, log: Log) {
  try {
    const { error } = await supabase.storage.from(SAMPLE_BUCKET).remove([path]);
    if (error) log.warn("could not delete a sample file", { sampleId });
  } catch {
    log.warn("could not delete a sample file", { sampleId });
  }
}

/** Step 1: create the pending sample and a signed upload URL for the browser. */
export async function beginSampleUploadAction(input: {
  mimeType: string;
  sizeBytes: number;
}): Promise<BeginUploadResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "beginSampleUpload", userId });

  const mimeType = input?.mimeType;
  const sizeBytes = input?.sizeBytes;
  if (
    !isSampleMime(mimeType) ||
    typeof sizeBytes !== "number" ||
    !Number.isSafeInteger(sizeBytes) ||
    sizeBytes < 1 ||
    sizeBytes > MAX_SAMPLE_BYTES
  ) {
    return fail(INVALID_FILE);
  }

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("begin_template_sample_upload", {
    p_vendor_id: owner.vendorId,
    p_mime_type: mimeType,
    p_size_bytes: sizeBytes,
  });
  if (error) {
    log.warn("begin_template_sample_upload failed", { code: error.code });
    return fail(messageForDbError(error.code));
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | { o_sample_id?: string; o_storage_path?: string }
    | null
    | undefined;
  if (!row?.o_sample_id || !row.o_storage_path) {
    log.error("begin_template_sample_upload returned no row");
    return fail(GENERIC);
  }
  const sampleId = row.o_sample_id;
  const path = row.o_storage_path;

  const signed = await supabase.storage.from(SAMPLE_BUCKET).createSignedUploadUrl(path);
  if (signed.error || !signed.data?.token) {
    log.error("could not create a signed upload URL", { sampleId });
    // Free the slot straight away; the pending row would otherwise count for an hour.
    await supabase.rpc("reject_template_sample_upload", { p_sample_id: sampleId });
    return fail(GENERIC);
  }

  return { ok: true, sampleId, path, token: signed.data.token };
}

/** Step 2: check the stored file's real bytes, then accept or reject the sample. */
export async function completeSampleUploadAction(sampleId: string): Promise<SampleActionResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "completeSampleUpload", userId });
  if (typeof sampleId !== "string" || !UUID.test(sampleId)) return fail(NOT_FOUND);

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const row = await loadSample(supabase, owner.vendorId, sampleId);
  if (row === "error") return fail(GENERIC);
  if (!row || row.status !== "pending_upload") return fail(NOT_FOUND);

  const reject = async () => {
    const { error } = await supabase.rpc("reject_template_sample_upload", {
      p_sample_id: sampleId,
    });
    if (error) log.warn("could not reject a sample", { code: error.code, sampleId });
  };

  const { data: blob, error: downloadError } = await supabase.storage
    .from(SAMPLE_BUCKET)
    .download(row.storage_path);
  if (downloadError || !blob) {
    // The browser's upload never arrived. Nothing is stored, so only the row needs closing.
    await reject();
    return fail("The upload did not finish. Please try again.");
  }

  const head = new Uint8Array(await blob.slice(0, 32).arrayBuffer());
  const tooBig = blob.size > MAX_SAMPLE_BYTES || blob.size < 1;
  const detected = detectImageMime(head);
  if (tooBig || detected !== row.mime_type) {
    log.warn("sample failed the file check", { sampleId, tooBig });
    await reject();
    await removeFile(supabase, row.storage_path, sampleId, log);
    return fail(
      tooBig
        ? "That file is larger than 10 MB. Choose a smaller photo or scan."
        : "That file is not a valid photo or scan. Choose a JPEG, PNG, WebP or HEIC image.",
    );
  }

  const { error } = await supabase.rpc("complete_template_sample_upload", {
    p_sample_id: sampleId,
    p_mime_type: row.mime_type,
    p_size_bytes: blob.size,
  });
  if (error) {
    log.warn("complete_template_sample_upload failed", { code: error.code, sampleId });
    return fail(messageForDbError(error.code));
  }

  log.info("sample uploaded", { sampleId });
  return { ok: true };
}

/** Discards an upload that did not finish, so it stops counting towards the limit. */
export async function cancelSampleUploadAction(sampleId: string): Promise<SampleActionResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "cancelSampleUpload", userId });
  if (typeof sampleId !== "string" || !UUID.test(sampleId)) return fail(NOT_FOUND);

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const row = await loadSample(supabase, owner.vendorId, sampleId);
  if (row === "error") return fail(GENERIC);
  if (!row) return fail(NOT_FOUND);

  const { error } = await supabase.rpc("reject_template_sample_upload", {
    p_sample_id: sampleId,
  });
  if (error) {
    log.warn("could not cancel a sample upload", { code: error.code, sampleId });
    return fail(messageForDbError(error.code));
  }
  await removeFile(supabase, row.storage_path, sampleId, log);
  return { ok: true };
}

/** Removes a live sample: the database row is marked removed, then its file is deleted. */
export async function removeSampleAction(sampleId: string): Promise<SampleActionResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "removeSample", userId });
  if (typeof sampleId !== "string" || !UUID.test(sampleId)) return fail(NOT_FOUND);

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const row = await loadSample(supabase, owner.vendorId, sampleId);
  if (row === "error") return fail(GENERIC);
  if (!row) return fail(NOT_FOUND);

  const { error } = await supabase.rpc("remove_template_sample", { p_sample_id: sampleId });
  if (error) {
    log.warn("remove_template_sample failed", { code: error.code, sampleId });
    return fail(messageForDbError(error.code));
  }
  await removeFile(supabase, row.storage_path, sampleId, log);
  log.info("sample removed", { sampleId });
  return { ok: true };
}
