/**
 * Central route table. Links are built from here so a path changes in one
 * place. Routes are added in the phase that implements their pages; nothing
 * here points at a page that does not exist yet.
 */
export const ROUTES = {
  home: "/",
  signIn: "/sign-in",
  signUp: "/sign-up",
  dashboard: "/dashboard",
  onboarding: "/onboarding",
  settings: "/settings",
  settingsBranding: "/settings/branding",
  invoiceDetails: "/settings/invoice-details",
  templateSample: "/template/sample",
  health: "/api/health",
} as const;

export type RouteKey = keyof typeof ROUTES;

/** Path of the analysis screen for one sample. The page checks the id again. */
export function templateAnalysePath(sampleId: string): string {
  return `/template/analyse/${encodeURIComponent(sampleId)}`;
}
