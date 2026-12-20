import { LOGO_BUCKET, LOGO_URL_SECONDS } from "@/lib/templates/logo-rules";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { BrandingValue } from "./branding";

export type VendorBranding = BrandingValue & {
  /** A short-lived signed URL to show the logo, or null when there is no logo. */
  logoUrl: string | null;
};

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * The branding of one vendor, or null if the caller cannot see it. Row Level
 * Security limits the row to vendors the caller belongs to. Throws if the lookup
 * itself fails, so a database error is never shown as "no branding". A logo that
 * cannot be signed is shown as no logo rather than failing the page.
 */
export async function getVendorBranding(vendorId: string): Promise<VendorBranding | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendors")
    .select("email, tagline, whatsapp_phone, logo_path")
    .eq("id", vendorId)
    .limit(1);

  if (error) throw new Error("Could not load your business branding.");
  const row = data?.[0];
  if (!row) return null;

  let logoUrl: string | null = null;
  const logoPath = textOrNull(row.logo_path);
  if (logoPath) {
    const signed = await supabase.storage
      .from(LOGO_BUCKET)
      .createSignedUrl(logoPath, LOGO_URL_SECONDS);
    logoUrl = signed.error ? null : (signed.data?.signedUrl ?? null);
  }

  return {
    email: textOrNull(row.email),
    tagline: textOrNull(row.tagline),
    whatsappPhone: textOrNull(row.whatsapp_phone),
    logoUrl,
  };
}
