import type { InvoiceDetailsErrors } from "@/lib/vendors/invoice-details";

/**
 * What the save-invoice-details action returns to the form. Lives outside
 * actions.ts because a "use server" file may only export async functions.
 * `attempt` increases on every response so the form can tell a new server
 * answer from one the person has already dealt with.
 */
export type InvoiceDetailsState = {
  attempt: number;
  errors: InvoiceDetailsErrors;
  formError?: string;
  saved?: boolean;
};

export const initialInvoiceDetailsState: InvoiceDetailsState = { attempt: 0, errors: {} };
