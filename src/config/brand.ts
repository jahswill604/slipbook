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
const DEFAULT_TAGLINE = "AI receipt digitisation for businesses";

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
