"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  validateInvoiceDetails,
  type InvoiceDetailsErrors,
} from "@/lib/vendors/invoice-details";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { readText } from "@/lib/vendors/profile";
import type { InvoiceDetailsState } from "./state";

/** Postgres validation errors from save_vendor_invoice_details, mapped to their field. */
function fieldForRejection(message: string): keyof InvoiceDetailsErrors | null {
  if (message.includes("email")) return "email";
  if (message.includes("tagline")) return "tagline";
  if (message.includes("phone")) return "extraPhones";
  if (message.includes("tax")) return "taxId";
  if (message.includes("payment")) return "paymentDetails";
  if (message.includes("footer")) return "footerNote";
  if (message.includes("currency")) return "currency";
  return null;
}

/**
 * Saves the invoice details through the save_vendor_invoice_details database
 * function, which checks that the caller owns the vendor, validates again,
 * saves and writes the audit entry (field names only, never the values).
 *
 * The vendor is the caller's own membership. A vendor id in the form is never
 * read, so a tampered form cannot point this at another business. Staff are
 * refused here for a clear message; the database refuses them regardless.
 */
export async function saveInvoiceDetailsAction(
  previous: InvoiceDetailsState,
  formData: FormData,
): Promise<InvoiceDetailsState> {
  const userId = await requireUserId();
  const attempt = previous.attempt + 1;
  const log = getLogger().child({ action: "saveInvoiceDetails", userId });

  let membership;
  try {
    membership = await getCurrentMembership(userId);
  } catch (error) {
    log.error("membership lookup failed", { error });
    return {
      attempt,
      errors: {},
      formError: "We could not check your account. Please try again.",
    };
  }
  if (!membership) redirect(ROUTES.onboarding);
  if (membership.role !== "owner") {
    return {
      attempt,
      errors: {},
      formError: "Only the business owner can change these details.",
    };
  }

  const parsed = validateInvoiceDetails({
    email: readText(formData, "email"),
    tagline: readText(formData, "tagline"),
    extraPhones: readText(formData, "extraPhones"),
    taxId: readText(formData, "taxId"),
    paymentDetails: readText(formData, "paymentDetails"),
    footerNote: readText(formData, "footerNote"),
    currency: readText(formData, "currency"),
  });
  if (!parsed.ok) return { attempt, errors: parsed.errors };

  const value = parsed.value;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("save_vendor_invoice_details", {
    p_vendor_id: membership.vendorId,
    p_email: value.email,
    p_tagline: value.tagline,
    p_extra_phones: value.extraPhones,
    p_tax_id: value.taxId,
    p_payment_details: value.paymentDetails,
    p_footer_note: value.footerNote,
    p_currency: value.currency,
  });

  if (error) {
    if (error.code === "28000") {
      log.warn("save_vendor_invoice_details rejected the session token", { code: error.code });
      return {
        attempt,
        errors: {},
        formError:
          "Your session could not be verified. Sign out, sign in again and retry.",
      };
    }
    if (error.code === "42501") {
      log.warn("save_vendor_invoice_details refused the caller", { code: error.code });
      return {
        attempt,
        errors: {},
        formError: "Only the business owner can change these details.",
      };
    }
    if (error.code === "55000") {
      log.warn("save_vendor_invoice_details refused a suspended vendor", { code: error.code });
      return {
        attempt,
        errors: {},
        formError:
          "This business account is suspended, so its details cannot be changed right now. Please contact support.",
      };
    }
    if (error.code === "22023") {
      const field = fieldForRejection(error.message ?? "");
      if (field) return { attempt, errors: { [field]: "Check this and try again." } };
    }
    log.error("save_vendor_invoice_details failed", { code: error.code });
    return {
      attempt,
      errors: {},
      formError: "We could not save your changes. Please try again.",
    };
  }

  log.info("invoice details saved");
  revalidatePath(ROUTES.invoiceDetails);
  revalidatePath(ROUTES.settings);
  return { attempt, errors: {}, saved: true };
}
