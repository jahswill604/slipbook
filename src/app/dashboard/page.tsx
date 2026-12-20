import type { Metadata } from "next";
import { UserButton } from "@clerk/nextjs";
import { requireUserId } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await requireUserId();
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <p className="text-base text-slate-500">
        You are signed in. Vendor onboarding arrives in Phase 4.
      </p>
      <UserButton />
    </main>
  );
}
