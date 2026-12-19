import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { ROUTES } from "@/config/routes";
import { safeNextPath } from "@/lib/auth/redirect";
import { getLogger } from "@/lib/logger";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function isConfirmType(value: string | null): value is Extract<EmailOtpType, "signup" | "email"> {
  return value === "signup" || value === "email";
}

/**
 * Landing point for the link in the confirmation email. It supports both link
 * styles Supabase can send: a PKCE `code`, or a `token_hash` with a type.
 * Password-recovery links are added with the password reset feature.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  const supabase = await createSupabaseServerClient();
  let confirmed = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    confirmed = !error;
    if (error) getLogger().warn("auth.confirm_failed", { code: error.code, via: "code" });
  } else if (tokenHash && isConfirmType(type)) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    confirmed = !error;
    if (error) getLogger().warn("auth.confirm_failed", { code: error.code, via: "token_hash" });
  }

  const target = confirmed
    ? safeNextPath(searchParams.get("next"))
    : `${ROUTES.login}?error=confirm_failed`;
  return NextResponse.redirect(new URL(target, origin));
}
