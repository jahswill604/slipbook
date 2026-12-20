/**
 * Business profile rules shared by the onboarding form (instant feedback) and
 * the server action (the check that counts). They mirror the database
 * constraints in 20261220000002_vendor_profile.sql, which remain the final
 * control: name 1 to 120 characters, address 1 to 300, phone in E.164 form,
 * category chosen from the vendor_categories table.
 */

/** Calling code assumed for numbers typed without one. Pilot market: Nigeria. */
export const DEFAULT_COUNTRY_CALLING_CODE = "234";

export const BUSINESS_NAME_MAX = 120;
export const ADDRESS_MAX = 300;

const E164 = /^\+[1-9][0-9]{7,14}$/;
const CATEGORY_CODE = /^[a-z][a-z0-9_]{1,40}$/;
/** Formatting people type in a phone number: digits, spaces, - . ( ) and a leading +. */
const PHONE_CHARACTERS = /^\+?[0-9\s\-().]+$/;

export type ProfileField = "name" | "address" | "phone" | "categoryCode";

export type ProfileInput = {
  name: string;
  address: string;
  phone: string;
  categoryCode: string;
};

export type ProfileErrors = Partial<Record<ProfileField, string>>;

export type ProfileResult =
  | { ok: true; value: ProfileInput }
  | { ok: false; errors: ProfileErrors };

/** Characters as the database counts them (code points, not UTF-16 units). */
function length(text: string): number {
  return [...text].length;
}

/**
 * Turns what a person typed into E.164 (+ and 8 to 15 digits), or null if it
 * cannot be read unambiguously. Never guesses digits: a number that starts
 * with neither +, 00, 0 nor the default calling code is rejected.
 */
export function normalisePhone(
  input: string,
  countryCallingCode: string = DEFAULT_COUNTRY_CALLING_CODE,
): string | null {
  const trimmed = input.trim();
  if (!trimmed || !PHONE_CHARACTERS.test(trimmed)) return null;

  const digits = trimmed.replace(/\D/g, "");
  let e164: string;
  if (trimmed.startsWith("+")) {
    e164 = `+${digits}`;
  } else if (digits.startsWith("00")) {
    e164 = `+${digits.slice(2)}`;
  } else if (digits.startsWith("0")) {
    e164 = `+${countryCallingCode}${digits.slice(1)}`;
  } else if (digits.startsWith(countryCallingCode)) {
    e164 = `+${digits}`;
  } else {
    return null;
  }

  // "+234 0803..." is a common slip: the national 0 is never part of E.164.
  const withStrayZero = `+${countryCallingCode}0`;
  if (e164.startsWith(withStrayZero)) {
    e164 = `+${countryCallingCode}${e164.slice(withStrayZero.length)}`;
  }

  return E164.test(e164) ? e164 : null;
}

export function validateBusinessProfile(raw: ProfileInput): ProfileResult {
  const errors: ProfileErrors = {};

  const name = raw.name.trim();
  if (length(name) === 0) errors.name = "Enter your business name.";
  else if (length(name) > BUSINESS_NAME_MAX)
    errors.name = `Business name must be ${BUSINESS_NAME_MAX} characters or fewer.`;

  const address = raw.address.trim();
  if (length(address) === 0) errors.address = "Enter your business address.";
  else if (length(address) > ADDRESS_MAX)
    errors.address = `Address must be ${ADDRESS_MAX} characters or fewer.`;

  const phone = normalisePhone(raw.phone);
  if (phone === null)
    errors.phone = "Enter a valid phone number, for example 0803 123 4567.";

  const categoryCode = raw.categoryCode.trim();
  if (!CATEGORY_CODE.test(categoryCode))
    errors.categoryCode = "Choose your business type.";

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { name, address, phone: phone as string, categoryCode },
  };
}

/** Reads a text field from a form; anything missing or not text becomes "". */
export function readText(form: FormData, key: string): string {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
}
