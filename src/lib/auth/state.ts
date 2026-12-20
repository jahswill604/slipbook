/** Shape returned by the auth server actions and read by the forms. */
export type AuthFieldErrors = {
  email?: string;
  password?: string;
};

export type AuthFormState = {
  status: "idle" | "error" | "success";
  /** Form-level message (not tied to one field). */
  message?: string;
  fieldErrors?: AuthFieldErrors;
  /** Echoed back so the email field is not cleared after a failed submit. */
  email?: string;
};

export const initialAuthState: AuthFormState = { status: "idle" };
