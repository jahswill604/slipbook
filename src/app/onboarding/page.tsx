import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { getBrand } from "@/config/brand";
import { requireUserId } from "@/lib/auth/session";
import {
  getCurrentMembership,
  listVendorCategories,
} from "@/lib/vendors/membership";
import { OnboardingForm } from "./onboarding-form";

export const metadata: Metadata = { title: "Set up your business" };

export default async function OnboardingPage() {
  const userId = await requireUserId();
  if (await getCurrentMembership(userId)) redirect(ROUTES.dashboard);

  const categories = await listVendorCategories();
  return (
    <main className="flex flex-1 items-start justify-center px-4 py-8 sm:items-center">
      <OnboardingForm categories={categories} brandName={getBrand().name} />
    </main>
  );
}
