import type { ProfileErrors } from "@/lib/vendors/profile";

/**
 * What the save-profile action returns to the form. Lives outside actions.ts
 * because a "use server" file may only export async functions. `attempt`
 * increases on every response so the form can tell a new server answer from
 * one the person has already dealt with.
 */
export type SettingsState = {
  attempt: number;
  errors: ProfileErrors;
  formError?: string;
  saved?: boolean;
};

export const initialSettingsState: SettingsState = { attempt: 0, errors: {} };
