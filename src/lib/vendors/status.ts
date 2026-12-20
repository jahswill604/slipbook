import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VendorStatus = "pending" | "active" | "suspended";

const STATUSES: readonly VendorStatus[] = ["pending", "active", "suspended"];

function isVendorStatus(value: unknown): value is VendorStatus {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

/**
 * The account status of one vendor. Row Level Security limits the row to
 * vendors the caller belongs to. Throws if the lookup fails or the value is
 * not one we know, so a database error is never shown as a real status.
 */
export async function getVendorStatus(vendorId: string): Promise<VendorStatus> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("status")
    .eq("id", vendorId)
    .limit(1);

  if (error) throw new Error("Could not load your business status.");
  const status = data?.[0]?.status;
  if (!isVendorStatus(status)) throw new Error("Could not load your business status.");
  return status;
}

/** What the dashboard tells the owner about the state of their account. */
export function describeVendorStatus(status: VendorStatus): string {
  switch (status) {
    case "pending":
      return "Your business is registered and waiting for the Slipbook team to activate it. You can keep your business details up to date in the meantime.";
    case "active":
      return "Your business is active. Receipt features are being added step by step.";
    case "suspended":
      return "Your business is suspended. Please contact the Slipbook team to have it restored.";
  }
}
