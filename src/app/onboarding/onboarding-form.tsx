"use client";

import { useActionState, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { VendorCategory } from "@/lib/vendors/membership";
import {
  ADDRESS_MAX,
  BUSINESS_NAME_MAX,
  validateBusinessProfile,
  type ProfileErrors,
} from "@/lib/vendors/profile";
import { createBusinessAction } from "./actions";
import { initialOnboardingState } from "./state";

type Props = { categories: VendorCategory[]; brandName: string };

const STEP_ONE_FIELDS = ["name", "address", "phone"] as const;

export function OnboardingForm({ categories, brandName }: Props) {
  const [state, formAction, pending] = useActionState(
    createBusinessAction,
    initialOnboardingState,
  );
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [categoryCode, setCategoryCode] = useState("");
  const [clientErrors, setClientErrors] = useState<ProfileErrors>({});
  // The server answer the person has already dealt with. Newer answers show.
  const [seenAttempt, setSeenAttempt] = useState(0);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const serverErrors: ProfileErrors = state.attempt === seenAttempt ? {} : state.errors;
  const formError = state.attempt === seenAttempt ? undefined : state.formError;
  const errors: ProfileErrors = { ...clientErrors, ...serverErrors };
  // If the server rejected a step-one field, take the person back to it.
  const activeStep = STEP_ONE_FIELDS.some((field) => serverErrors[field]) ? 1 : step;

  function moveTo(next: 1 | 2) {
    setStep(next);
    setSeenAttempt(state.attempt);
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function handleContinue() {
    const result = validateBusinessProfile({ name, address, phone, categoryCode });
    const found = result.ok ? {} : result.errors;
    const stepOne: ProfileErrors = {};
    for (const field of STEP_ONE_FIELDS) if (found[field]) stepOne[field] = found[field];
    setClientErrors(stepOne);
    setSeenAttempt(state.attempt);
    if (Object.keys(stepOne).length === 0) moveTo(2);
  }

  // Enter on step 1 means "Continue". Step 2 goes on to the server action.
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (activeStep === 1) {
      event.preventDefault();
      handleContinue();
    }
  }

  return (
    <Card className="w-full max-w-md p-6">
      <p className="text-sm font-semibold text-brand">{brandName}</p>
      <p className="mt-4 text-sm text-muted">Step {activeStep} of 2</p>
      <div aria-hidden="true" className="mt-2 flex gap-2">
        <span className="h-1.5 flex-1 rounded-full bg-primary" />
        <span
          className={cn(
            "h-1.5 flex-1 rounded-full",
            activeStep === 2 ? "bg-primary" : "bg-border",
          )}
        />
      </div>

      <h1
        ref={headingRef}
        tabIndex={-1}
        className="mt-5 text-2xl font-bold text-foreground focus:outline-none"
      >
        {activeStep === 1 ? "Business information" : "Select your business type"}
      </h1>
      <p className="mt-1 text-base text-muted">
        {activeStep === 1
          ? "Tell us about your business."
          : "This helps us set up your workspace."}
      </p>

      {formError ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error-text"
        >
          {formError}
        </p>
      ) : null}

      <form
        action={formAction}
        onSubmit={handleSubmit}
        noValidate
        className="mt-5 flex flex-col gap-4"
      >
        <div hidden={activeStep !== 1} className="flex flex-col gap-4">
          <Input
            label="Business name"
            name="name"
            autoComplete="organization"
            required
            maxLength={BUSINESS_NAME_MAX}
            value={name}
            onChange={(event) => setName(event.target.value)}
            error={errors.name}
          />
          <Input
            label="Business address"
            name="address"
            autoComplete="street-address"
            required
            maxLength={ADDRESS_MAX}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            error={errors.address}
          />
          <Input
            label="Phone number"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            required
            hint="Start with 0 or include your country code."
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            error={errors.phone}
          />
          <Button type="submit" className="w-full">
            Continue
          </Button>
        </div>

        <div hidden={activeStep !== 2} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">Business type</legend>
            {categories.length === 0 ? (
              <p role="alert" className="text-sm text-error-text">
                Business types could not be loaded. Refresh the page to try again.
              </p>
            ) : null}
            {categories.map((category) => {
              const selected = categoryCode === category.code;
              return (
                <label
                  key={category.code}
                  className={cn(
                    "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 text-base text-foreground",
                    "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-primary",
                    selected
                      ? "border-primary bg-primary/5"
                      : "border-border bg-surface hover:bg-background",
                  )}
                >
                  <input
                    type="radio"
                    name="categoryCode"
                    value={category.code}
                    checked={selected}
                    onChange={() => {
                      setCategoryCode(category.code);
                      setSeenAttempt(state.attempt);
                    }}
                    className="size-4 accent-primary"
                  />
                  {category.label}
                </label>
              );
            })}
            {errors.categoryCode ? (
              <p role="alert" className="text-sm text-error-text">
                {errors.categoryCode}
              </p>
            ) : null}
          </fieldset>
          <div className="flex gap-3">
            <Button variant="secondary" onClick={() => moveTo(1)} disabled={pending}>
              Back
            </Button>
            <Button
              type="submit"
              loading={pending}
              disabled={categoryCode === ""}
              className="flex-1"
            >
              Create business
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
