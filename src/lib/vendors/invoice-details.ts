/**
 * Invoice header details a business gives for its invoice design: email,
 * tagline, extra phone numbers, tax id, payment details, footer note and
 * currency. Shared by the form (instant feedback) and the server action (the
 * check that counts). The limits mirror the constraints in
 * 20261220000009_vendor_invoice_details.sql, which remain the final control.
 *
 * Pure code with no server or browser dependencies. Nothing is ever filled in
 * for the vendor: a blank field stays blank.
 */

import type { BusinessProfile } from "@/lib/templates/design-v2";
import { normalisePhone } from "./profile";

export const EMAIL_MAX = 120;
export const TAGLINE_MAX = 100;
export const TAX_ID_MAX = 60;
export const LONG_TEXT_MAX = 300;
/** The main number lives on the vendor profile; these are extra. */
export const MAX_EXTRA_PHONES = 3;
export const DEFAULT_CURRENCY = "NGN";

export const CURRENCY_OPTIONS = [
  { code: "NGN", label: "Nigerian naira (NGN)" },
  { code: "USD", label: "US dollar (USD)" },
  { code: "GBP", label: "British pound (GBP)" },
  { code: "EUR", label: "Euro (EUR)" },
  { code: "GHS", label: "Ghanaian cedi (GHS)" },
  { code: "KES", label: "Kenyan shilling (KES)" },
  { code: "ZAR", label: "South African rand (ZAR)" },
] as const;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CURRENCY = /^[A-Z]{3}$/;

export type InvoiceDetailsField =
  | "email"
  | "tagline"
  | "extraPhones"
  | "taxId"
  | "paymentDetails"
  | "footerNote"
  | "currency";

export type InvoiceDetailsErrors = Partial<Record<InvoiceDetailsField, string>>;

/** What the form sends: every field as text. */
export type InvoiceDetailsInput = {
  email: string;
  tagline: string;
  /** One number per line (commas and semicolons also separate). */
  extraPhones: string;
  taxId: string;
  paymentDetails: string;
  footerNote: string;
  currency: string;
};

/** The cleaned values. Blank text is null. */
export type InvoiceDetails = {
  email: string | null;
  tagline: string | null;
  /** E.164 numbers, at most three, no duplicates. */
  extraPhones: string[];
  taxId: string | null;
  paymentDetails: string | null;
  footerNote: string | null;
  currency: string;
};

export const EMPTY_INVOICE_DETAILS: InvoiceDetails = {
  email: null,
  tagline: null,
  extraPhones: [],
  taxId: null,
  paymentDetails: null,
  footerNote: null,
  currency: DEFAULT_CURRENCY,
};

export type InvoiceDetailsResult =
  | { ok: true; value: InvoiceDetails }
  | { ok: false; errors: InvoiceDetailsErrors };

/** Characters as the database counts them (code points, not UTF-16 units). */
function length(text: string): number {
  return [...text].length;
}

export function validateInvoiceDetails(raw: InvoiceDetailsInput): InvoiceDetailsResult {
  const errors: InvoiceDetailsErrors = {};

  const optionalText = (
    value: string,
    max: number,
    field: InvoiceDetailsField,
    message: string,
  ): string | null => {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    if (length(trimmed) > max) {
      errors[field] = message;
      return null;
    }
    return trimmed;
  };

  let email: string | null = null;
  const emailRaw = raw.email.trim();
  if (emailRaw !== "") {
    if (length(emailRaw) > EMAIL_MAX || !EMAIL.test(emailRaw)) {
      errors.email = "Enter a valid email address, for example shop@example.com.";
    } else {
      email = emailRaw;
    }
  }

  const tagline = optionalText(
    raw.tagline,
    TAGLINE_MAX,
    "tagline",
    `Tagline must be ${TAGLINE_MAX} characters or fewer.`,
  );
  const taxId = optionalText(
    raw.taxId,
    TAX_ID_MAX,
    "taxId",
    `This must be ${TAX_ID_MAX} characters or fewer.`,
  );
  const paymentDetails = optionalText(
    raw.paymentDetails,
    LONG_TEXT_MAX,
    "paymentDetails",
    `Payment details must be ${LONG_TEXT_MAX} characters or fewer.`,
  );
  const footerNote = optionalText(
    raw.footerNote,
    LONG_TEXT_MAX,
    "footerNote",
    `Footer note must be ${LONG_TEXT_MAX} characters or fewer.`,
  );

  const extraPhones: string[] = [];
  let badPhone = false;
  for (const part of raw.extraPhones.split(/[\n,;]+/)) {
    const entry = part.trim();
    if (entry === "") continue;
    const normalised = normalisePhone(entry);
    if (normalised === null) badPhone = true;
    else if (!extraPhones.includes(normalised)) extraPhones.push(normalised);
  }
  if (badPhone) {
    errors.extraPhones = "Check these numbers, for example 0803 123 4567.";
  } else if (extraPhones.length > MAX_EXTRA_PHONES) {
    errors.extraPhones = `Add up to ${MAX_EXTRA_PHONES} extra numbers.`;
  }

  const currency = raw.currency.trim().toUpperCase() || DEFAULT_CURRENCY;
  if (!CURRENCY.test(currency)) errors.currency = "Choose a currency.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { email, tagline, extraPhones, taxId, paymentDetails, footerNote, currency },
  };
}

/**
 * Builds the design profile from the business profile and the invoice details.
 * Nothing is invented: a blank detail stays out. The address is split into
 * lines only where the vendor typed line breaks. There is no logo yet; the logo
 * upload is a later step.
 */
export function toBusinessProfile(
  vendor: { name: string; phone: string | null; address: string | null },
  details: InvoiceDetails,
): BusinessProfile {
  const addressLines = (vendor.address ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .slice(0, 5);

  const phones: string[] = [];
  for (const phone of [vendor.phone, ...details.extraPhones]) {
    if (phone && phone.trim() !== "" && !phones.includes(phone)) phones.push(phone);
  }

  return {
    name: vendor.name,
    addressLines,
    phones: phones.slice(0, 4),
    ...(details.email ? { email: details.email } : {}),
    ...(details.tagline ? { tagline: details.tagline } : {}),
    ...(details.taxId ? { taxId: details.taxId } : {}),
    ...(details.paymentDetails ? { paymentDetails: details.paymentDetails } : {}),
    ...(details.footerNote ? { footerNote: details.footerNote } : {}),
  };
}
