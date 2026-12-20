"use client";

import { useActionState, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { VendorCategory } from "@/lib/vendors/membership";
import {
  ADDRESS_MAX,
  BUSINESS_NAME_MAX,
  validateBusinessProfile,
  type ProfileErrors,
} from "@/lib/vendors/profile";
import type { VendorProfile } from "@/lib/vendors/settings";
import { updateBusinessProfileAction } from "./actions";
import { initialSettingsState } from "./state";

type Props = {
  initial: VendorProfile;
  categories: VendorCategory[];
  /** Only the owner can save; staff see the details read-only. */
  canEdit: boolean;
};

export function SettingsForm({ initial, categories, canEdit }: Props) {
  const [state, formAction, pending] = useActionState(
    updateBusinessProfileAction,
    initialSettingsState,
  );
  // The server answer the person has already dealt with. Newer answers show.
  const [seenAttempt, setSeenAttempt] = useState(0);
  const fresh = state.attempt !== seenAttempt;
  // New saved values remount the fields so they show what is stored, such as
  // a phone number the server normalised.
  const fieldsKey = [
    initial.name,
    initial.categoryCode ?? "",
    initial.phone ?? "",
    initial.address ?? "",
  ].join("\u0000");

  return (
    <ProfileFields
      key={fieldsKey}
      initial={initial}
      categories={categories}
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
  serverErrors: ProfileErrors;
  formError?: string;
  saved: boolean;
  onEdit: () => void;
};

function ProfileFields({
  initial,
  categories,
  canEdit,
  formAction,
  pending,
  serverErrors,
  formError,
  saved,
  onEdit,
}: FieldsProps) {
  const [name, setName] = useState(initial.name);
  const [address, setAddress] = useState(initial.address ?? "");
  const [phone, setPhone] = useState(initial.phone ?? "");
  const [categoryCode, setCategoryCode] = useState(initial.categoryCode ?? "");
  const [clientErrors, setClientErrors] = useState<ProfileErrors>({});
  const errors: ProfileErrors = { ...clientErrors, ...serverErrors };

  const selectId = useId();
  const selectErrorId = `${selectId}-error`;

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
    const result = validateBusinessProfile({ name, address, phone, categoryCode });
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
        <p className="text-sm text-muted">
          Only the business owner can change these details.
        </p>
      ) : null}

      <Input
        label="Business name"
        name="name"
        autoComplete="organization"
        required
        maxLength={BUSINESS_NAME_MAX}
        disabled={!canEdit}
        value={name}
        onChange={(event) => {
          setName(event.target.value);
          edited();
        }}
        error={errors.name}
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor={selectId} className="text-sm font-medium text-foreground">
          Business category
          <span aria-hidden="true" className="text-error">
            {" "}
            *
          </span>
        </label>
        <select
          id={selectId}
          name="categoryCode"
          required
          disabled={!canEdit}
          value={categoryCode}
          onChange={(event) => {
            setCategoryCode(event.target.value);
            edited();
          }}
          aria-invalid={errors.categoryCode ? true : undefined}
          aria-describedby={errors.categoryCode ? selectErrorId : undefined}
          className={cn(
            "min-h-11 rounded-lg border bg-surface px-3 text-base text-foreground",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary",
            "disabled:cursor-not-allowed disabled:opacity-50",
            errors.categoryCode ? "border-error" : "border-border",
          )}
        >
          <option value="">Choose your business type</option>
          {categories.map((category) => (
            <option key={category.code} value={category.code}>
              {category.label}
            </option>
          ))}
        </select>
        {errors.categoryCode ? (
          <p id={selectErrorId} role="alert" className="text-sm text-error-text">
            {errors.categoryCode}
          </p>
        ) : null}
      </div>

      <Input
        label="Phone number"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        required
        disabled={!canEdit}
        hint="Start with 0 or include your country code."
        value={phone}
        onChange={(event) => {
          setPhone(event.target.value);
          edited();
        }}
        error={errors.phone}
      />

      <Input
        label="Business address"
        name="address"
        autoComplete="street-address"
        required
        maxLength={ADDRESS_MAX}
        disabled={!canEdit}
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          edited();
        }}
        error={errors.address}
      />

      {canEdit ? (
        <Button type="submit" loading={pending} className="w-full sm:w-auto sm:self-start">
          Save changes
        </Button>
      ) : null}
    </form>
  );
}
