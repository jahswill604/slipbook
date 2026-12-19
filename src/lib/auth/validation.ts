/**
 * Input validation for the auth forms. This runs on the server; the browser's
 * own checks are only a convenience. Messages are safe to show to the user.
 */
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MIN_LENGTH = 8;
/** bcrypt, which Supabase Auth uses, ignores bytes past 72. */
export const PASSWORD_MAX_BYTES = 72;
const LOGIN_PASSWORD_MAX_LENGTH = 1024;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function validateEmail(email: string): string | undefined {
  if (email.length === 0) return "Enter your email address.";
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    return "Enter a valid email address.";
  }
  return undefined;
}

/** Rules for choosing a password at registration. */
export function validateNewPassword(password: unknown): string | undefined {
  if (typeof password !== "string" || password.length === 0) {
    return "Choose a password.";
  }
  if (password.trim().length === 0) {
    return "Your password cannot be only spaces.";
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Use no more than ${PASSWORD_MAX_BYTES} characters.`;
  }
  return undefined;
}

/**
 * Login only checks that something was entered. Enforcing the registration
 * rules here would lock out anyone whose password predates a rule change.
 */
export function validateLoginPassword(password: unknown): string | undefined {
  if (typeof password !== "string" || password.length === 0) {
    return "Enter your password.";
  }
  if (password.length > LOGIN_PASSWORD_MAX_LENGTH) {
    return "That password is too long.";
  }
  return undefined;
}
