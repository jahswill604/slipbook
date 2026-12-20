"use server";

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
import type { OnboardingState } from "./state";

/** Postgres errors create_vendor raises, mapped to the field they are about. */
function fieldForRejection(message: string): keyof ProfileErrors | null {
  if (message.includes("category")) return "categoryCode";
  if (message.includes("phone")) return "phone";
  if (message.includes("address")) return "address";
  if (message.includes("name")) return "name";
  return null;
}

/**
 * Creates the signed-in user's business through the create_vendor database
 * function, which also makes them its owner. Everything is validated here on
 * the server; the form's checks are only for quick feedback. The database
 * re-checks it all and Row Level Security applies because the call runs as
 * the user.
 */
export async function createBusinessAction(
  previous: OnboardingState,
  formData: FormData,
): Promise<OnboardingState> {
  const userId = await requireUserId();
  const attempt = previous.attempt + 1;
  const log = getLogger().child({ action: "createBusiness", userId });

  const parsed = validateBusinessProfile({
    name: readText(formData, "name"),
    address: readText(formData, "address"),
    phone: readText(formData, "phone"),
    categoryCode: readText(formData, "categoryCode"),
  });
  if (!parsed.ok) return { attempt, errors: parsed.errors };

  // One business per account in V1. A failed lookup must not fall through to
  // creating a second business.
  let alreadyHasBusiness: boolean;
  try {
    alreadyHasBusiness = (await getCurrentMembership(userId)) !== null;
  } catch (error) {
    log.error("membership lookup failed", { error });
    return {
      attempt,
      errors: {},
      formError: "We could not check your account. Please try again.",
    };
  }
  if (alreadyHasBusiness) redirect(ROUTES.dashboard);

  const { name, categoryCode, phone, address } = parsed.value;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("create_vendor", {
    p_name: name,
    p_category_code: categoryCode,
    p_phone: phone,
    p_address: address,
  });

  if (error) {
    if (error.code === "28000") {
      // Signed in to Clerk but Supabase did not accept the token.
      log.warn("create_vendor rejected the session token", { code: error.code });
      return {
        attempt,
        errors: {},
        formError:
          "Your session could not be verified. Sign out, sign in again and retry.",
      };
    }
    if (error.code === "23505") {
      // The database allows one owned business per account. A double tap or a
      // second tab got there first, so the business exists: go to it.
      log.info("business already exists for this account");
      redirect(ROUTES.dashboard);
    }
    if (error.code === "22023") {
      const field = fieldForRejection(error.message ?? "");
      if (field) return { attempt, errors: { [field]: "Check this and try again." } };
    }
    log.error("create_vendor failed", { code: error.code });
    return {
      attempt,
      errors: {},
      formError: "We could not create your business. Please try again.",
    };
  }

  log.info("business created");
  redirect(ROUTES.dashboard);
}
