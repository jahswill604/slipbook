import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/card";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getInvoiceDetails } from "@/lib/vendors/invoice-details-data";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { InvoiceDetailsForm } from "./invoice-details-form";

export const metadata: Metadata = { title: "Invoice details" };

export default async function InvoiceDetailsPage() {
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);

  const details = await getInvoiceDetails(membership.vendorId);

  return (
    <main className="flex flex-1 justify-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col gap-4">
        <Link
          href={ROUTES.settings}
          className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Back to settings
        </Link>
        <h1 className="text-2xl font-bold text-foreground">Invoice details</h1>
        <Card className="p-6">
          <h2 className="text-lg font-semibold text-foreground">Your invoice header</h2>
          <p className="mt-1 text-sm text-muted">
            Your invoice design is built from these details and your business name, number and
            address. Anything you leave blank stays blank. Logo upload comes in the next step.
          </p>
          <div className="mt-5">
            <InvoiceDetailsForm initial={details} canEdit={membership.role === "owner"} />
          </div>
        </Card>
      </div>
    </main>
  );
}
