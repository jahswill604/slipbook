import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { DOCUMENT_LABEL } from "@/config/brand";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import {
  getCurrentMembership,
  listVendorCategories,
} from "@/lib/vendors/membership";
import { getVendorProfile } from "@/lib/vendors/settings";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Business settings" };

export default async function SettingsPage() {
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);

  const [profile, categories] = await Promise.all([
    getVendorProfile(membership.vendorId),
    listVendorCategories(),
  ]);
  if (!profile) throw new Error("Could not load your business profile.");

  return (
    <main className="flex flex-1 justify-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4">
        <Link
          href={ROUTES.dashboard}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to dashboard
        </Link>
        <h1 className="text-2xl font-bold text-foreground">Business settings</h1>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground">Business profile</h2>
          <p className="mt-1 text-sm text-muted">
            These details identify your business in your workspace.
          </p>
          <div className="mt-5">
            <SettingsForm
              initial={profile}
              categories={categories}
              canEdit={membership.role === "owner"}
            />
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground first-letter:uppercase">
            {DOCUMENT_LABEL.singular} branding
          </h2>
          <p className="mt-1 text-sm text-muted">
            Your logo, email, tagline and WhatsApp number appear on the {DOCUMENT_LABEL.plural} we
            design for your business.
          </p>
          <Link
            href={ROUTES.settingsBranding}
            className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
          >
            Manage logo and contact details
          </Link>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground first-letter:uppercase">
            {DOCUMENT_LABEL.singular} details
          </h2>
          <p className="mt-1 text-sm text-muted">
            Extra phone numbers, tax or registration number, payment details, footer note and
            currency for your {DOCUMENT_LABEL.plural}.
          </p>
          <Link
            href={ROUTES.invoiceDetails}
            className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
          >
            Edit {DOCUMENT_LABEL.singular} details
          </Link>
        </Card>
      </div>
    </main>
  );
}
