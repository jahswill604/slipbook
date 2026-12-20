import { createSupabaseServerClient } from "@/lib/supabase/server";

export type VendorProfile = {
  name: string;
  /** Null only for businesses created before categories existed. */
  categoryCode: string | null;
  phone: string | null;
  address: string | null;
};

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * The business profile of one vendor, or null if the caller cannot see it.
 * Row Level Security limits the row to vendors the caller belongs to; the id
 * filter just picks which one. Throws if the lookup itself fails, so a
 * database error is never shown as "no profile".
 */
export async function getVendorProfile(vendorId: string): Promise<VendorProfile | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("name, category_code, phone, address")
    .eq("id", vendorId)
    .limit(1);

  if (error) throw new Error("Could not load your business profile.");
  const row = data?.[0];
  if (!row) return null;
  return {
    name: String(row.name),
    categoryCode: textOrNull(row.category_code),
    phone: textOrNull(row.phone),
    address: textOrNull(row.address),
  };
}
