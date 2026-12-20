/**
 * Central route table. Links are built from here so a path changes in one
 * place. Routes are added in the phase that implements their pages; nothing
 * here points at a page that does not exist yet.
 */
export const ROUTES = {
  home: "/",
  login: "/login",
  register: "/register",
  authConfirm: "/auth/confirm",
  health: "/api/health",
} as const;

export type RouteKey = keyof typeof ROUTES;
