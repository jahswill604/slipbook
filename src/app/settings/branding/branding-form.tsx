"use client";

import { useActionState, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  EMAIL_MAX,
  TAGLINE_MAX,
  validateBranding,
  type BrandingErrors,
  type BrandingValue,
} from "@/lib/vendors/branding";
import { updateBrandingAction } from "./actions";
import { initialBrandingState } from "./state";

type Props = {
  initial: BrandingValue;
  /** Only the owner can save; staff see the details read-only. */
  canEdit: boolean;
};

export function BrandingForm({ initial, canEdit }: Props) {
  const [state, formAction, pending] = useActionState(updateBrandingAction, initialBrandingState);
  // The server answer the person has already dealt with. Newer answers show.
  const [seenAttempt, setSeenAttempt] = useState(0);
  const fresh = state.attempt !== seenAttempt;
  // New saved values remount the fields so they show what is stored, such as a
  // phone number the server normalised.
  const fieldsKey = [initial.email ?? "", initial.tagline ?? "", initial.whatsappPhone ?? ""].join(
    "\u0000",
  );

  return (
    <BrandingFields
      key={fieldsKey}
      initial={initial}
      canEdit={canEdit}
      formAction={formAction}
      pending={pending}
      serverErrors={fresh ? state.errors : {}}
      formError={fresh ? state.formError : undefined}
      saved={fresh && state.saved === true}
      onEdit={() => setSeenAttempt(state.attempt)}
    />
  );
}

type FieldsProps = Props & {
  formAction: (formData: FormData) => void;
  pending: boolean;
  serverErrors: BrandingErrors;
  formError?: string;
  saved: boolean;
  onEdit: () => void;
};

function BrandingFields({
  initial,
  canEdit,
  formAction,
  pending,
  serverErrors,
  formError,
  saved,
  onEdit,
}: FieldsProps) {
  const [email, setEmail] = useState(initial.email ?? "");
  const [tagline, setTagline] = useState(initial.tagline ?? "");
  const [whatsappPhone, setWhatsappPhone] = useState(initial.whatsappPhone ?? "");
  const [clientErrors, setClientErrors] = useState<BrandingErrors>({});
  const errors: BrandingErrors = { ...clientErrors, ...serverErrors };

  function edited() {
    setClientErrors({});
    onEdit();
  }

  // Quick feedback only; the server action and the database check it again.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (!canEdit) {
      event.preventDefault();
      return;
    }
    const result = validateBranding({ email, tagline, whatsappPhone });
    if (!result.ok) {
      event.preventDefault();
      setClientErrors(result.errors);
    }
  }

  return (
    <form action={formAction} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
      {saved ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-text"
        >
          Changes saved.
        </p>
      ) : null}
      {formError ? (
        <p
          role="alert"
          className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error-text"
        >
          {formError}
        </p>
      ) : null}
      {!canEdit ? (
        <p className="text-sm text-muted">Only the business owner can change these details.</p>
      ) : null}

      <Input
        label="Business email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        maxLength={EMAIL_MAX}
        disabled={!canEdit}
        hint="Optional. Shown on your invoices."
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          edited();
        }}
        error={errors.email}
      />

      <Input
        label="Tagline"
        name="tagline"
        maxLength={TAGLINE_MAX}
        disabled={!canEdit}
        hint="Optional. A short line under your business name, for example “Genuine phones, fair prices”."
        value={tagline}
        onChange={(event) => {
          setTagline(event.target.value);
          edited();
        }}
        error={errors.tagline}
      />

      <Input
        label="WhatsApp number"
        name="whatsappPhone"
        type="tel"
        inputMode="tel"
        disabled={!canEdit}
        hint="Optional. Start with 0 or include your country code."
        value={whatsappPhone}
        onChange={(event) => {
          setWhatsappPhone(event.target.value);
          edited();
        }}
        error={errors.whatsappPhone}
      />

      {canEdit ? (
        <Button type="submit" loading={pending} className="w-full sm:w-auto sm:self-start">
          Save changes
        </Button>
      ) : null}
    </form>
  );
}
