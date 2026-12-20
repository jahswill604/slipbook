"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { analyseSampleAction } from "@/app/template/analysis/actions";
import type { AnalyseSampleResult } from "@/app/template/analysis/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import type { AnalysisFailureCode } from "@/lib/templates/analysis";
import { failureMessage, isRetryableFailure } from "@/lib/templates/analysis-messages";
import { FALLBACK_TEMPLATE, type TemplateDefinition } from "@/lib/templates/definition";
import { DefinitionReview } from "./definition-review";

export type PanelState = {
  running: boolean;
  success: { definition: TemplateDefinition; finishedOn: string | null } | null;
  lastFailure: AnalysisFailureCode | null;
};

type Props = {
  sampleId: string;
  /** Only the business owner can start an analysis. */
  canAnalyse: boolean;
  state: PanelState;
};

type Done = Extract<AnalyseSampleResult, { ok: true }>;

const GENERIC_ERROR = "Something went wrong. Check your connection and try again.";

export function AnalysePanel({ sampleId, canAnalyse, state }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Done | null>(null);

  async function analyse() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await analyseSampleAction(sampleId);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setOutcome(result);
      router.refresh();
    } catch {
      setError(GENERIC_ERROR);
    } finally {
      setBusy(false);
    }
  }

  // What to show: the result of this visit if there is one, otherwise what is stored.
  const standard = outcome
    ? outcome.source === "fallback"
    : state.success === null && state.lastFailure !== null;
  const definition: TemplateDefinition | null =
    outcome?.definition ?? state.success?.definition ?? (standard ? FALLBACK_TEMPLATE : null);
  const failure: AnalysisFailureCode | null = outcome
    ? outcome.source === "fallback"
      ? outcome.failureCode
      : null
    : state.lastFailure;
  const retryable =
    outcome?.source === "fallback"
      ? outcome.retryable
      : failure === null
        ? true
        : isRetryableFailure(failure);
  const analysedOn = !outcome && !standard ? state.success?.finishedOn : null;
  const waiting = state.running && !busy && !outcome;

  return (
    <div className="flex flex-col gap-4">
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error-text"
        >
          {error}
        </p>
      ) : null}

      <Card className="p-6">
        <h2 className="text-lg font-semibold text-foreground">Recreate your layout</h2>
        <p className="mt-1 text-sm text-muted">
          We read the printed layout of this sample: headings, labels, columns and totals. Anything
          written by hand is ignored. Nothing is used for your {DOCUMENT_LABEL.plural} until you
          approve it, and editing and approval come in the next steps.
        </p>

        {!canAnalyse ? (
          <p className="mt-4 text-sm text-foreground">
            Only the business owner can analyse a sample.
          </p>
        ) : waiting ? (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <p role="status" className="text-sm text-foreground">
              An analysis of this sample is already running.
            </p>
            <Button variant="secondary" onClick={() => router.refresh()}>
              Check again
            </Button>
          </div>
        ) : failure !== null && !retryable ? (
          <div className="mt-4">
            <Link
              href={ROUTES.templateSample}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
            >
              Back to your samples
            </Link>
          </div>
        ) : (
          <div className="mt-4">
            <Button loading={busy} onClick={analyse} className="w-full sm:w-auto">
              {definition ? "Analyse again" : `Analyse this ${DOCUMENT_LABEL.singular}`}
            </Button>
            {busy ? (
              <p role="status" className="mt-3 text-sm text-muted">
                Reading your {DOCUMENT_LABEL.singular}. This can take up to a minute.
              </p>
            ) : null}
          </div>
        )}
      </Card>

      {failure !== null ? (
        <p
          role="status"
          className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-text"
        >
          {failureMessage(failure)}
        </p>
      ) : null}

      {definition ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">Your layout</h2>
            {standard ? (
              <Badge tone="neutral">Standard layout</Badge>
            ) : (
              <Badge tone="success">Recreated from your sample</Badge>
            )}
          </div>
          <p className="text-sm text-muted">
            {standard
              ? "This is the standard layout. It has no logo and no business details of its own: they are filled in from your profile."
              : "Check each item against your original. Items marked “Check this” were hard to read or are a best guess."}
            {analysedOn ? ` Analysed on ${analysedOn}.` : ""}
          </p>
          <DefinitionReview definition={definition} />
        </div>
      ) : null}
    </div>
  );
}
