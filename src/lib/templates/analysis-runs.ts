import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AnalysisFailureCode } from "./analysis";
import { isAnalysisFailureCode } from "./analysis-messages";
import type { TemplateDefinition } from "./definition";
import { validateTemplateDefinition } from "./definition-validate";

/** A run still marked running after this long is treated as dead (the database does the same). */
const STALE_RUN_MS = 5 * 60 * 1000;

export type AnalysisState = {
  /** An analysis for this sample is in progress right now. */
  running: boolean;
  /** The most recent result that passed the validator, if any. */
  success: { definition: TemplateDefinition; finishedAt: string | null } | null;
  /** Set only when the newest run failed. */
  lastFailure: AnalysisFailureCode | null;
};

type RunRow = {
  status: string;
  failure_code: string | null;
  result: unknown;
  created_at: string;
  finished_at: string | null;
};

/**
 * What the screen needs to know about a sample's analyses. Row Level Security limits the
 * rows to the caller's own business. A stored result is validated again before it is used,
 * so a damaged row can never put unchecked data on screen. Throws if the query fails, so a
 * database error never looks like "not analysed yet".
 */
export async function getAnalysisState(
  sampleId: string,
  now: number = Date.now(),
): Promise<AnalysisState> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("template_analysis_runs")
    .select("status, failure_code, result, created_at, finished_at")
    .eq("sample_id", sampleId)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw new Error("Could not load the analysis result.");

  const rows = (data ?? []) as RunRow[];
  const latest = rows[0];
  if (!latest) return { running: false, success: null, lastFailure: null };

  const running =
    latest.status === "running" && now - Date.parse(latest.created_at) < STALE_RUN_MS;

  let success: AnalysisState["success"] = null;
  for (const row of rows) {
    if (row.status !== "succeeded") continue;
    const checked = validateTemplateDefinition(row.result);
    if (checked.ok) {
      success = { definition: checked.definition, finishedAt: row.finished_at };
      break;
    }
  }

  const lastFailure =
    latest.status === "failed"
      ? isAnalysisFailureCode(latest.failure_code)
        ? latest.failure_code
        : "provider_error"
      : null;

  return { running, success, lastFailure };
}
