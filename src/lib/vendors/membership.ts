import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VendorMembership = {
  vendorId: string;
  role: string;
  vendorName: string | null;
};

export type VendorCategory = { code: string; label: string };

/**
 * The signed-in user's business, or null if they have not created one yet.
 *
 * Throws if the lookup itself fails. A failed lookup must never look like
 * "no business": that would send an existing vendor back into onboarding.
 * Row Level Security limits the rows; the user_id filter just picks the
 * caller's own membership (owners can also see their staff's rows).
 */
export async function getCurrentMembership(
  userId: string,
): Promise<VendorMembership | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendor_members")
    .select("vendor_id, role, vendors(name)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1);

  if (error) throw new Error("Could not load your business.");
  const row = data?.[0];
  if (!row) return null;
  return {
    vendorId: String(row.vendor_id),
    role: String(row.role),
    vendorName: embeddedName(row.vendors),
  };
}

/** PostgREST returns a to-one embed as an object; the client types it as an array. */
function embeddedName(embedded: unknown): string | null {
  const first = Array.isArray(embedded) ? embedded[0] : embedded;
  if (first && typeof first === "object" && "name" in first) {
    const name = (first as { name: unknown }).name;
    return typeof name === "string" ? name : null;
  }
  return null;
}

/** Business types for the onboarding picker, in display order. */
export async function listVendorCategories(): Promise<VendorCategory[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendor_categories")
    .select("code, label")
    .order("sort_order", { ascending: true });

  if (error) throw new Error("Could not load business types.");
  return (data ?? []) as VendorCategory[];
}
