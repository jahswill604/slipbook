import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getVendorBranding } from "@/lib/vendors/branding-store";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { BrandingForm } from "./branding-form";
import { LogoUploader } from "./logo-uploader";

export const metadata: Metadata = { title: "Invoice branding" };

export default async function BrandingPage() {
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);

  const branding = await getVendorBranding(membership.vendorId);
  if (!branding) throw new Error("Could not load your business branding.");
  const canEdit = membership.role === "owner";

  return (
    <main className="flex flex-1 justify-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4">
        <Link
          href={ROUTES.settings}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to settings
        </Link>
        <h1 className="text-2xl font-bold text-foreground first-letter:uppercase">
          {DOCUMENT_LABEL.singular} branding
        </h1>
        <p className="text-sm text-muted">
          Add your logo and contact details. We use them, with your business name, address and phone
          number, to design a {DOCUMENT_LABEL.singular} that is unique to your business. You review
          and approve it before anything is used.
        </p>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground">Logo</h2>
          <div className="mt-4">
            <LogoUploader canEdit={canEdit} logoUrl={branding.logoUrl} />
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground">Contact details</h2>
          <p className="mt-1 text-sm text-muted">
            All optional. Your business name, address and phone number come from your business
            settings.
          </p>
          <div className="mt-5">
            <BrandingForm
              initial={{
                email: branding.email,
                tagline: branding.tagline,
                whatsappPhone: branding.whatsappPhone,
              }}
              canEdit={canEdit}
            />
          </div>
        </Card>
      </div>
    </main>
  );
}
