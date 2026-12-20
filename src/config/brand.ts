/**
 * Brand configuration. The product name and tagline are config-driven so the
 * brand can change without touching components (the design marks the logo as
 * replaceable). Override via NEXT_PUBLIC_* variables.
 */
export type BrandConfig = {
  name: string;
  tagline: string;
};

const DEFAULT_NAME = "Slipbook";
const DEFAULT_TAGLINE = "AI invoice digitisation for businesses";

/**
 * What a vendor's paper documents are called on screen. The pilot market issues
 * carbon-copy invoice books, so the default is "invoice". Screens build their
 * wording from this one value (lower case, for use inside sentences). Database
 * table and function names (for example receipt_template_samples) are internal
 * and do not change with it.
 */
export const DOCUMENT_LABEL = {
  singular: "invoice",
  plural: "invoices",
} as const;

export function getBrand(
  env: Record<string, string | undefined> = process.env,
): BrandConfig {
  const name = env.NEXT_PUBLIC_BRAND_NAME?.trim();
  const tagline = env.NEXT_PUBLIC_BRAND_TAGLINE?.trim();
  return {
    name: name ? name : DEFAULT_NAME,
    tagline: tagline ? tagline : DEFAULT_TAGLINE,
  };
}
