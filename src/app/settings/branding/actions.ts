"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/vendors/membership";
import { validateBranding, type BrandingField } from "@/lib/vendors/branding";
import { readText } from "@/lib/vendors/profile";
import type { BrandingState } from "./state";

/** Postgres validation errors from update_vendor_branding, mapped to their field. */
function fieldForRejection(message: string): BrandingField | null {
  if (message.includes("email")) return "email";
  if (message.includes("tagline")) return "tagline";
  if (message.includes("whatsapp")) return "whatsappPhone";
  return null;
}

/**
 * Saves the business branding through the update_vendor_branding database
 * function, which checks that the caller owns the vendor, validates again,
 * updates and writes the audit entry.
 *
 * The vendor is the caller's own membership. A vendor id in the form is never
 * read, so a tampered form cannot point this at another business.
 */
export async function updateBrandingAction(
  previous: BrandingState,
  formData: FormData,
): Promise<BrandingState> {
  const userId = await requireUserId();
  const attempt = previous.attempt + 1;
  const log = getLogger().child({ action: "updateBranding", userId });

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

  const parsed = validateBranding({
    email: readText(formData, "email"),
    tagline: readText(formData, "tagline"),
    whatsappPhone: readText(formData, "whatsappPhone"),
  });
  if (!parsed.ok) return { attempt, errors: parsed.errors };

  const { email, tagline, whatsappPhone } = parsed.value;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_vendor_branding", {
    p_vendor_id: membership.vendorId,
    p_email: email,
    p_tagline: tagline,
    p_whatsapp_phone: whatsappPhone,
  });

  if (error) {
    if (error.code === "28000") {
      log.warn("update_vendor_branding rejected the session token", { code: error.code });
      return {
        attempt,
        errors: {},
        formError: "Your session could not be verified. Sign out, sign in again and retry.",
      };
    }
    if (error.code === "42501") {
      log.warn("update_vendor_branding refused the caller", { code: error.code });
      return {
        attempt,
        errors: {},
        formError: "Only the business owner can change these details.",
      };
    }
    if (error.code === "55000") {
      log.warn("update_vendor_branding refused a suspended vendor", { code: error.code });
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
    log.error("update_vendor_branding failed", { code: error.code });
    return {
      attempt,
      errors: {},
      formError: "We could not save your changes. Please try again.",
    };
  }

  log.info("business branding saved");
  revalidatePath(ROUTES.settingsBranding);
  return { attempt, errors: {}, saved: true };
}
