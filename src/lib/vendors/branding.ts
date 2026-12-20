/**
 * Business branding rules shared by the branding form (instant feedback) and
 * the server action (the check that counts). They mirror the constraints in
 * 20261220000009_vendor_branding.sql, which remain the final control:
 * email at most 254 characters in a plain address shape, tagline at most 120
 * characters, WhatsApp number in E.164 form. Every field is optional; a blank
 * value clears the field.
 */
import { normalisePhone } from "./profile";

export const TAGLINE_MAX = 120;
export const EMAIL_MAX = 254;

/** The same shape the database checks: something@something.something, no spaces. */
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/* eslint-disable-next-line no-control-regex -- stripping control characters is the point */
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;

export type BrandingField = "email" | "tagline" | "whatsappPhone";

/** What a person typed. */
export type BrandingInput = {
  email: string;
  tagline: string;
  whatsappPhone: string;
};

/** What is stored. Null means not set. */
export type BrandingValue = {
  email: string | null;
  tagline: string | null;
  whatsappPhone: string | null;
};

export type BrandingErrors = Partial<Record<BrandingField, string>>;

export type BrandingResult =
  | { ok: true; value: BrandingValue }
  | { ok: false; errors: BrandingErrors };

/** Characters as the database counts them (code points, not UTF-16 units). */
function length(text: string): number {
  return [...text].length;
}

export function validateBranding(raw: BrandingInput): BrandingResult {
  const errors: BrandingErrors = {};

  const emailText = raw.email.trim().toLowerCase();
  let email: string | null = null;
  if (emailText !== "") {
    if (emailText.length > EMAIL_MAX || !EMAIL.test(emailText)) {
      errors.email = "Enter a valid email address, for example sales@yourshop.ng.";
    } else {
      email = emailText;
    }
  }

  // Control characters (new lines, tabs) are replaced by a space so a pasted
  // tagline stays on one line, then runs of spaces are collapsed.
  const taglineText = raw.tagline.replace(CONTROL_CHARACTERS, " ").replace(/\s+/g, " ").trim();
  let tagline: string | null = null;
  if (taglineText !== "") {
    if (length(taglineText) > TAGLINE_MAX) {
      errors.tagline = `Tagline must be ${TAGLINE_MAX} characters or fewer.`;
    } else {
      tagline = taglineText;
    }
  }

  const whatsappText = raw.whatsappPhone.trim();
  let whatsappPhone: string | null = null;
  if (whatsappText !== "") {
    whatsappPhone = normalisePhone(whatsappText);
    if (whatsappPhone === null) {
      errors.whatsappPhone = "Enter a valid WhatsApp number, for example 0803 123 4567.";
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { email, tagline, whatsappPhone } };
}
