"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import {
  CURRENCY_OPTIONS,
  EMAIL_MAX,
  LONG_TEXT_MAX,
  TAGLINE_MAX,
  TAX_ID_MAX,
  validateInvoiceDetails,
  type InvoiceDetails,
  type InvoiceDetailsErrors,
} from "@/lib/vendors/invoice-details";
import { saveInvoiceDetailsAction } from "./actions";
import { initialInvoiceDetailsState } from "./state";

type Props = {
  initial: InvoiceDetails;
  /** Only the owner can save; staff see the details read-only. */
  canEdit: boolean;
};

export function InvoiceDetailsForm({ initial, canEdit }: Props) {
  const [state, formAction, pending] = useActionState(
    saveInvoiceDetailsAction,
    initialInvoiceDetailsState,
  );
  // The server answer the person has already dealt with. Newer answers show.
  const [seenAttempt, setSeenAttempt] = useState(0);
  const fresh = state.attempt !== seenAttempt;
  // New saved values remount the fields so they show what is stored.
  const fieldsKey = [
    initial.email ?? "",
    initial.tagline ?? "",
    initial.extraPhones.join(","),
    initial.taxId ?? "",
    initial.paymentDetails ?? "",
    initial.footerNote ?? "",
    initial.currency,
  ].join("\u0000");

  return (
    <Fields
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
  serverErrors: InvoiceDetailsErrors;
  formError?: string;
  saved: boolean;
  onEdit: () => void;
};

function Fields({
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
  const [extraPhones, setExtraPhones] = useState(initial.extraPhones.join("\n"));
  const [taxId, setTaxId] = useState(initial.taxId ?? "");
  const [paymentDetails, setPaymentDetails] = useState(initial.paymentDetails ?? "");
  const [footerNote, setFooterNote] = useState(initial.footerNote ?? "");
  const [currency, setCurrency] = useState(initial.currency);
  const [clientErrors, setClientErrors] = useState<InvoiceDetailsErrors>({});
  const errors: InvoiceDetailsErrors = { ...clientErrors, ...serverErrors };

  const currencyId = useId();
  const currencyErrorId = `${currencyId}-error`;
  const currencies = CURRENCY_OPTIONS.some((option) => option.code === initial.currency)
    ? CURRENCY_OPTIONS
    : [...CURRENCY_OPTIONS, { code: initial.currency, label: initial.currency }];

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
    const result = validateInvoiceDetails({
      email,
      tagline,
      extraPhones,
      taxId,
      paymentDetails,
      footerNote,
      currency,
    });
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
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        maxLength={EMAIL_MAX}
        disabled={!canEdit}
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
        hint="A short line under your business name. Leave it blank if you do not use one."
        value={tagline}
        onChange={(event) => {
          setTagline(event.target.value);
          edited();
        }}
        error={errors.tagline}
      />

      <TextArea
        label="Other phone numbers"
        name="extraPhones"
        rows={3}
        disabled={!canEdit}
        hint="One per line, up to 3. Your main number is in Business settings."
        value={extraPhones}
        onChange={(value) => {
          setExtraPhones(value);
          edited();
        }}
        error={errors.extraPhones}
      />

      <Input
        label="Tax or registration number"
        name="taxId"
        maxLength={TAX_ID_MAX}
        disabled={!canEdit}
        value={taxId}
        onChange={(event) => {
          setTaxId(event.target.value);
          edited();
        }}
        error={errors.taxId}
      />

      <TextArea
        label="Payment details"
        name="paymentDetails"
        rows={3}
        maxLength={LONG_TEXT_MAX}
        disabled={!canEdit}
        hint="For example bank name and account number, printed on your invoices."
        value={paymentDetails}
        onChange={(value) => {
          setPaymentDetails(value);
          edited();
        }}
        error={errors.paymentDetails}
      />

      <TextArea
        label="Footer note"
        name="footerNote"
        rows={2}
        maxLength={LONG_TEXT_MAX}
        disabled={!canEdit}
        hint="For example a thank-you line or your return policy."
        value={footerNote}
        onChange={(value) => {
          setFooterNote(value);
          edited();
        }}
        error={errors.footerNote}
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={currencyId} className="text-sm font-medium text-foreground">
          Currency
        </label>
        <select
          id={currencyId}
          name="currency"
          disabled={!canEdit}
          value={currency}
          onChange={(event) => {
            setCurrency(event.target.value);
            edited();
          }}
          aria-invalid={errors.currency ? true : undefined}
          aria-describedby={errors.currency ? currencyErrorId : undefined}
          className={cn(
            "min-h-11 rounded-lg border bg-surface px-3 text-base text-foreground",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
            "disabled:cursor-not-allowed disabled:opacity-50",
            errors.currency ? "border-error" : "border-border",
          )}
        >
          {currencies.map((option) => (
            <option key={option.code} value={option.code}>
              {option.label}
            </option>
          ))}
        </select>
        {errors.currency ? (
          <p id={currencyErrorId} role="alert" className="text-sm text-error-text">
            {errors.currency}
          </p>
        ) : null}
      </div>

      {canEdit ? (
        <Button type="submit" loading={pending} className="w-full sm:w-auto sm:self-start">
          Save changes
        </Button>
      ) : null}
    </form>
  );
}

type TextAreaProps = {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  rows: number;
  maxLength?: number;
  disabled?: boolean;
  hint?: string;
  error?: string;
};

function TextArea({
  label,
  name,
  value,
  onChange,
  rows,
  maxLength,
  disabled,
  hint,
  error,
}: TextAreaProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={cn(
          "rounded-lg border bg-surface px-3 py-2 text-base text-foreground",
          "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
          "disabled:cursor-not-allowed disabled:opacity-50",
          error ? "border-error" : "border-border",
        )}
      />
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-sm text-error-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
