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
  templateSample: "/template/sample",
  health: "/api/health",
} as const;

export type RouteKey = keyof typeof ROUTES;
