import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { UserButton } from "@clerk/nextjs";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getCurrentMembership } from "@/lib/vendors/membership";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const userId = await requireUserId();
  const membership = await getCurrentMembership(userId);
  if (!membership) redirect(ROUTES.onboarding);

  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">{membership.vendorName ?? "Dashboard"}</h1>
      <p className="text-base text-slate-500">
        Your business is set up. Receipt template setup arrives in Phase 5.
      </p>
      <Link
        href={ROUTES.settings}
        className="inline-flex min-h-11 items-center text-base font-semibold text-primary hover:underline"
      >
        Business settings
      </Link>
      <UserButton />
    </main>
  );
}
