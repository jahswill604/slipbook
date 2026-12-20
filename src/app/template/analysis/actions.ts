"use server";

import { redirect } from "next/navigation";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { createAiProvider } from "@/integrations/ai";
import type { AiProvider } from "@/integrations/ai/types";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  analyseSampleImage,
  fallbackOutcome,
  prepareSampleImage,
  type AnalysisFailureCode,
  type AnalysisOutcome,
} from "@/lib/templates/analysis";
import { MAX_SAMPLE_BYTES, SAMPLE_BUCKET } from "@/lib/templates/sample-rules";
import { getCurrentMembership } from "@/lib/vendors/membership";
import type { AnalyseSampleResult } from "./types";

/*
 * Server action: read an uploaded invoice sample with the AI provider.
 *
 * Steps: check the caller owns a business and the sample is theirs and uploaded; check the
 * AI provider is configured (if not, nothing is recorded and the standard template is
 * returned); open a run with begin_template_analysis; download the stored file; check its
 * real bytes; ask the provider; then close the run with complete_ or fail_template_analysis.
 * The vendor id always comes from the caller's own membership. The database enforces
 * ownership, suspension and the run limits again.
 *
 * Logs hold ids and failure codes only: never file paths, the image, or anything the
 * model returned.
 */

type Log = ReturnType<typeof getLogger>;
type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

type SampleRow = {
  id: string;
  vendor_id: string;
  storage_path: string;
  status: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const GENERIC = "Something went wrong. Please try again.";
const NOT_FOUND = "We could not find that sample. Please try again.";
const OWNER_ONLY = `Only the business owner can analyse an ${DOCUMENT_LABEL.singular} sample.`;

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
      return "Your business is suspended, so analysis is paused.";
    case "55006":
      return "This sample is already being analysed. Wait a moment and check again.";
    case "54000":
      return "You have reached today's limit of analyses for this sample. Try again tomorrow.";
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

/** The caller's own vendor's sample row, or null. Row Level Security applies. */
async function loadSample(
  supabase: Supabase,
  vendorId: string,
  sampleId: string,
): Promise<SampleRow | null | "error"> {
  const { data, error } = await supabase
    .from("receipt_template_samples")
    .select("id, vendor_id, storage_path, status")
    .eq("id", sampleId)
    .maybeSingle();
  if (error) return "error";
  const row = data as SampleRow | null;
  if (!row || row.vendor_id !== vendorId) return null;
  return row;
}

/** Closes a run as failed. A failure here is logged, never shown: the run expires on its own. */
async function closeRun(
  supabase: Supabase,
  runId: string,
  failureCode: AnalysisFailureCode,
  log: Log,
): Promise<void> {
  try {
    const { error } = await supabase.rpc("fail_template_analysis", {
      p_run_id: runId,
      p_failure_code: failureCode,
    });
    if (error) log.warn("could not close an analysis run", { code: error.code, runId });
  } catch {
    log.warn("could not close an analysis run", { runId });
  }
}

/** Records the failure, then returns the standard template to the caller. */
async function failRunAndFallback(
  supabase: Supabase,
  runId: string,
  failureCode: AnalysisFailureCode,
  retryable: boolean,
  log: Log,
): Promise<AnalyseSampleResult> {
  await closeRun(supabase, runId, failureCode, log);
  return fromFallback(runId, fallbackOutcome(failureCode, retryable));
}

function fromFallback(runId: string | null, outcome: AnalysisOutcome): AnalyseSampleResult {
  if (outcome.kind !== "fallback") return fail(GENERIC);
  return {
    ok: true,
    source: "fallback",
    runId,
    failureCode: outcome.failureCode,
    retryable: outcome.retryable,
    definition: outcome.definition,
  };
}

async function runAnalysis(args: {
  supabase: Supabase;
  provider: AiProvider;
  sample: SampleRow;
  runId: string;
  log: Log;
}): Promise<AnalyseSampleResult> {
  const { supabase, provider, sample, runId, log } = args;

  const { data: blob, error: downloadError } = await supabase.storage
    .from(SAMPLE_BUCKET)
    .download(sample.storage_path);
  if (downloadError || !blob) {
    return failRunAndFallback(supabase, runId, "image_unavailable", true, log);
  }
  if (blob.size < 1 || blob.size > MAX_SAMPLE_BYTES) {
    return failRunAndFallback(supabase, runId, "unsupported_type", false, log);
  }

  const prepared = prepareSampleImage(new Uint8Array(await blob.arrayBuffer()));
  if (!prepared.ok) {
    return failRunAndFallback(supabase, runId, prepared.failureCode, false, log);
  }

  const outcome = await analyseSampleImage(provider, prepared.image);
  if (outcome.kind === "fallback") {
    return failRunAndFallback(supabase, runId, outcome.failureCode, outcome.retryable, log);
  }

  const { error } = await supabase.rpc("complete_template_analysis", {
    p_run_id: runId,
    p_result: outcome.definition,
    p_model: outcome.model,
  });
  if (error) {
    log.warn("complete_template_analysis failed", { code: error.code, runId });
    await closeRun(supabase, runId, "provider_error", log);
    return fail(messageForDbError(error.code));
  }

  log.info("sample analysed", { runId, flagged: outcome.flaggedKeys.length });
  return {
    ok: true,
    source: "ai",
    runId,
    definition: outcome.definition,
    flaggedKeys: outcome.flaggedKeys,
  };
}

/**
 * Analyse one of the caller's uploaded samples. Owner only. One attempt per call: a vendor
 * who sees a retryable fallback can call it again (the database limits runs per sample
 * and per vendor).
 */
export async function analyseSampleAction(sampleId: string): Promise<AnalyseSampleResult> {
  const userId = await requireUserId();
  const log = getLogger().child({ action: "analyseSample", userId });
  if (typeof sampleId !== "string" || !UUID.test(sampleId)) return fail(NOT_FOUND);

  const owner = await loadOwner(userId, log);
  if (!owner.ok) return owner;

  const supabase = await createSupabaseServerClient();
  const sample = await loadSample(supabase, owner.vendorId, sampleId);
  if (sample === "error") return fail(GENERIC);
  if (!sample || sample.status !== "uploaded") return fail(NOT_FOUND);

  const provider = createAiProvider();
  if (!provider.ok) {
    // Nothing was attempted, so no run is recorded and no limit is used up.
    log.warn("analysis skipped: AI provider is not configured");
    return fromFallback(null, fallbackOutcome("not_configured", false));
  }

  const begun = await supabase.rpc("begin_template_analysis", { p_sample_id: sampleId });
  if (begun.error) {
    log.warn("begin_template_analysis failed", { code: begun.error.code });
    return fail(messageForDbError(begun.error.code));
  }
  const runId = begun.data;
  if (typeof runId !== "string" || !UUID.test(runId)) {
    log.error("begin_template_analysis returned no run id");
    return fail(GENERIC);
  }

  try {
    return await runAnalysis({ supabase, provider: provider.value, sample, runId, log });
  } catch (error) {
    log.error("analysis failed unexpectedly", { error });
    await closeRun(supabase, runId, "provider_error", log);
    return fail(GENERIC);
  }
}
