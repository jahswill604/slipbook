import type { BrandingErrors } from "@/lib/vendors/branding";

/**
 * What the save-branding action returns to the form. Lives outside actions.ts
 * because a "use server" file may only export async functions. `attempt`
 * increases on every response so the form can tell a new server answer from
 * one the person has already dealt with.
 */
export type BrandingState = {
  attempt: number;
  errors: BrandingErrors;
  formError?: string;
  saved?: boolean;
};

export const initialBrandingState: BrandingState = { attempt: 0, errors: {} };

export type BeginLogoResult =
  | { ok: true; path: string; token: string }
  | { ok: false; message: string };

export type LogoActionResult = { ok: true } | { ok: false; message: string };
