import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DEFAULT_CURRENCY, EMPTY_INVOICE_DETAILS, type InvoiceDetails } from "./invoice-details";

function textOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/**
 * The invoice details of one vendor. A vendor that has never saved any has no
 * row, which reads as all blank with the default currency. Row Level Security
 * limits the row to vendors the caller belongs to; the id filter just picks
 * which one. Throws if the lookup itself fails, so a database error is never
 * shown as "nothing saved".
 */
export async function getInvoiceDetails(vendorId: string): Promise<InvoiceDetails> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vendor_invoice_details")
    .select("email, tagline, extra_phones, tax_id, payment_details, footer_note, currency")
    .eq("vendor_id", vendorId)
    .limit(1);

  if (error) throw new Error("Could not load your invoice details.");
  const row = data?.[0];
  if (!row) return EMPTY_INVOICE_DETAILS;

  return {
    email: textOrNull(row.email),
    tagline: textOrNull(row.tagline),
    extraPhones: Array.isArray(row.extra_phones)
      ? row.extra_phones.filter((phone: unknown): phone is string => typeof phone === "string")
      : [],
    taxId: textOrNull(row.tax_id),
    paymentDetails: textOrNull(row.payment_details),
    footerNote: textOrNull(row.footer_note),
    currency: textOrNull(row.currency) ?? DEFAULT_CURRENCY,
  };
}
