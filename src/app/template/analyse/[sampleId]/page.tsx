import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { formatBytes } from "@/lib/templates/sample-rules";
import { getAnalysisState } from "@/lib/templates/analysis-runs";
import { listUploadedSamples } from "@/lib/templates/samples";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { AnalysePanel } from "../analyse-panel";

export const metadata: Metadata = { title: "Recreate your layout" };

// Reading a photo with the AI provider can take up to a minute.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Formatted here, on the server, so the date does not depend on the viewer's device.
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Africa/Lagos",
});

type Props = { params: Promise<{ sampleId: string }> };

export default async function AnalysePage({ params }: Props) {
  const { sampleId } = await params;
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);
  if (!UUID.test(sampleId)) notFound();

  // Row Level Security limits these to the caller's own business, so another business's
  // sample id simply is not in the list.
  const samples = await listUploadedSamples(membership.vendorId);
  const sample = samples.find((item) => item.id === sampleId);
  if (!sample) notFound();

  const state = await getAnalysisState(sampleId);

  return (
    <main className="flex flex-1 justify-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4">
        <Link
          href={ROUTES.templateSample}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to your samples
        </Link>
        <h1 className="text-2xl font-bold text-foreground">Recreate your layout</h1>
        <p className="text-sm text-muted">
          {DOCUMENT_LABEL.singular.charAt(0).toUpperCase() + DOCUMENT_LABEL.singular.slice(1)} sample
          uploaded {sample.uploadedAt ? dateFormat.format(new Date(sample.uploadedAt)) : "on an unknown date"}
          , {formatBytes(sample.sizeBytes)}.
        </p>
        <AnalysePanel
          sampleId={sampleId}
          canAnalyse={membership.role === "owner"}
          state={{
            running: state.running,
            lastFailure: state.lastFailure,
            success: state.success
              ? {
                  definition: state.success.definition,
                  finishedOn: state.success.finishedAt
                    ? dateFormat.format(new Date(state.success.finishedAt))
                    : null,
                }
              : null,
          }}
        />
      </div>
    </main>
  );
}
