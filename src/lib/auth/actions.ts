"use server";

import { redirect } from "next/navigation";
import { ROUTES } from "@/config/routes";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getRequestOrigin } from "./origin";
import { safeNextPath } from "./redirect";
import type { AuthFieldErrors, AuthFormState } from "./state";
import {
  normalizeEmail,
  validateEmail,
  validateLoginPassword,
  validateNewPassword,
} from "./validation";

const GENERIC_REGISTER_ERROR =
  "We could not create your account. Please try again.";
const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";

function hasErrors(errors: AuthFieldErrors): boolean {
  return Boolean(errors.email || errors.password);
}

export async function registerAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get("email"));
  const password = formData.get("password");

  const fieldErrors: AuthFieldErrors = {};
  const emailError = validateEmail(email);
  const passwordError = validateNewPassword(password);
  if (emailError) fieldErrors.email = emailError;
  if (passwordError) fieldErrors.password = passwordError;
  if (hasErrors(fieldErrors) || typeof password !== "string") {
    return { status: "error", fieldErrors, email };
  }

  const supabase = await createSupabaseServerClient();
  const origin = await getRequestOrigin();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${origin}${ROUTES.authConfirm}` },
  });

  if (error) {
    // Log the error code only; messages can contain the address.
    getLogger().warn("auth.register_failed", { code: error.code, status: error.status });
    if (error.code === "weak_password") {
      return {
        status: "error",
        email,
        fieldErrors: { password: "Choose a stronger password." },
      };
    }
    if (error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
      return { status: "error", email, message: RATE_LIMITED };
    }
    return { status: "error", email, message: GENERIC_REGISTER_ERROR };
  }

  // A session exists only when the project does not require email confirmation.
  if (data.session) redirect(ROUTES.home);

  return {
    status: "success",
    email,
    message: "Check your email to confirm your account.",
  };
}

export async function loginAction(
  _previous: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const email = normalizeEmail(formData.get("email"));
  const password = formData.get("password");

  const fieldErrors: AuthFieldErrors = {};
  const emailError = validateEmail(email);
  const passwordError = validateLoginPassword(password);
  if (emailError) fieldErrors.email = emailError;
  if (passwordError) fieldErrors.password = passwordError;
  if (hasErrors(fieldErrors) || typeof password !== "string") {
    return { status: "error", fieldErrors, email };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    getLogger().warn("auth.login_failed", { code: error.code, status: error.status });
    if (error.code === "email_not_confirmed") {
      return {
        status: "error",
        email,
        message: "Confirm your email address first. Check your inbox for the link.",
      };
    }
    if (error.code === "over_request_rate_limit") {
      return { status: "error", email, message: RATE_LIMITED };
    }
    // One message for unknown email and wrong password, so the form cannot be
    // used to discover which addresses have accounts.
    return { status: "error", email, message: "Incorrect email or password." };
  }

  redirect(safeNextPath(formData.get("next")));
}
