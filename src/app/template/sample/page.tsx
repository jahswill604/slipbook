import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { MAX_SAMPLES_PER_VENDOR, formatBytes } from "@/lib/templates/sample-rules";
import { listUploadedSamples } from "@/lib/templates/samples";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { SampleUploader, type SampleView } from "./sample-uploader";

export const metadata: Metadata = { title: "Invoice sample" };

// Formatted here, on the server, so the date does not depend on the viewer's device.
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeZone: "Africa/Lagos",
});

export default async function ReceiptSamplePage() {
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);

  const samples = await listUploadedSamples(membership.vendorId);
  const views: SampleView[] = samples.map((sample) => ({
    id: sample.id,
    uploadedOn: sample.uploadedAt ? dateFormat.format(new Date(sample.uploadedAt)) : "Date unknown",
    size: formatBytes(sample.sizeBytes),
  }));

  return (
    <main className="flex flex-1 justify-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4">
        <Link
          href={ROUTES.settings}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to settings
        </Link>
        <h1 className="text-2xl font-bold text-foreground">Invoice sample</h1>
        <p className="text-sm text-muted">
          Upload a clear photo or scan of one of your existing {DOCUMENT_LABEL.plural}. A blank
          page from your invoice book works well. We keep the original safely and private to your
          business. In the next step it is used to recreate your {DOCUMENT_LABEL.singular} layout,
          and you will review and approve it before anything is used.
        </p>
        <SampleUploader
          canUpload={membership.role === "owner"}
          samples={views}
          slotsLeft={Math.max(0, MAX_SAMPLES_PER_VENDOR - views.length)}
        />
      </div>
    </main>
  );
}
