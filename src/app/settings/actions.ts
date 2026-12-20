"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { requireUserId } from "@/lib/auth/session";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getCurrentMembership } from "@/lib/vendors/membership";
import {
  readText,
  validateBusinessProfile,
  type ProfileErrors,
} from "@/lib/vendors/profile";
import type { SettingsState } from "./state";

/** Postgres validation errors from update_vendor_profile, mapped to their field. */
function fieldForRejection(message: string): keyof ProfileErrors | null {
  if (message.includes("category")) return "categoryCode";
  if (message.includes("phone")) return "phone";
  if (message.includes("address")) return "address";
  if (message.includes("name")) return "name";
  return null;
}

/**
 * Saves the business profile through the update_vendor_profile database
 * function, which checks that the caller owns the vendor, validates again,
 * updates and writes the audit entry.
 *
 * The vendor is the caller's own membership. A vendor id in the form is never
 * read, so a tampered form cannot point this at another business. Staff are
 * refused here for a clear message; the database refuses them regardless.
 */
export async function updateBusinessProfileAction(
  previous: SettingsState,
  formData: FormData,
): Promise<SettingsState> {
  const userId = await requireUserId();
  const attempt = previous.attempt + 1;
  const log = getLogger().child({ action: "updateBusinessProfile", userId });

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

  const parsed = validateBusinessProfile({
    name: readText(formData, "name"),
    address: readText(formData, "address"),
    phone: readText(formData, "phone"),
    categoryCode: readText(formData, "categoryCode"),
  });
  if (!parsed.ok) return { attempt, errors: parsed.errors };

  const { name, categoryCode, phone, address } = parsed.value;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_vendor_profile", {
    p_vendor_id: membership.vendorId,
    p_name: name,
    p_category_code: categoryCode,
    p_phone: phone,
    p_address: address,
  });

  if (error) {
    if (error.code === "28000") {
      // Signed in to Clerk but Supabase did not accept the token.
      log.warn("update_vendor_profile rejected the session token", { code: error.code });
      return {
        attempt,
        errors: {},
        formError:
          "Your session could not be verified. Sign out, sign in again and retry.",
      };
    }
    if (error.code === "42501") {
      log.warn("update_vendor_profile refused the caller", { code: error.code });
      return {
        attempt,
        errors: {},
        formError: "Only the business owner can change these details.",
      };
    }
    if (error.code === "55000") {
      // The platform admin has suspended this business.
      log.warn("update_vendor_profile refused a suspended vendor", { code: error.code });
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
    log.error("update_vendor_profile failed", { code: error.code });
    return {
      attempt,
      errors: {},
      formError: "We could not save your changes. Please try again.",
    };
  }

  log.info("business profile saved");
  // The dashboard shows the business name.
  revalidatePath(ROUTES.settings);
  revalidatePath(ROUTES.dashboard);
  return { attempt, errors: {}, saved: true };
}
