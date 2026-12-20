# Development Roadmap

Rule for every item: BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Repo and design audit, architecture docs, roadmap | Done |
| 1 | Foundation: Next.js scaffold, config, design tokens, shared components, routing, error handling, logging, CI | Done |
| 2 | Database: schema, migrations, tenant model, roles, RLS, storage policies, security tests | Done (tasks 1 to 4) |
| 3 | Auth with Clerk: sign-in, sign-up, logout, password reset, sessions, protected routes | Done (verified live on the dev project, see HANDOFF.md) |
| 4 | Vendor management: registration, categories, profile, membership, settings | In progress (tasks 1 to 3 done and most audit follow-ups merged; staff membership not started) |
| 5 | Template recreation: sample upload, AI analysis, definition, preview, editing, approval, versioning | In progress (tasks 1, 1b, the Groq adapter and 2a to 2d are merged; versions, approval, a rendered preview, editing and history remain) |
| 6 | Invoice ingestion: upload UI, private storage, validation, jobs, status | Not started |
| 7 | AI extraction: adapter, structured output, validation, uncertainty, duplicates | Not started |
| 8 | Review and approval UI | Not started |
| 9 | PDF generation, preview, download, version preservation | Not started |
| 10 | Invoice and customer libraries | Not started |
| 11 | Administration: dashboard, vendors, usage, jobs, audit | Not started |
| 12 | Production readiness: security review, isolation tests, performance, backup and recovery, accessibility, deployment | Not started |

## Phase 1 tasks

- Task 1 (done): Next.js and TypeScript scaffold, Vitest, brand config, GitHub Actions CI.
- Task 2 (done): design tokens and shared Button, Input, Card, Badge components.
- Task 3 (done): typed environment validation, redacting structured logger, error, global-error and not-found screens, server error logging, health route, route table.
- Route groups (public, auth, app, admin), navigation and the app shell are created in the phases that add their pages (3, 4, 8, 10, 11), because a group with no real pages would be a non-functional placeholder.

## Phase 2 tasks

- Task 1 (done): `vendors`, `vendor_members`, RLS, `create_vendor()`, tenant isolation tests.
- Task 2 (done): `audit_logs`, private storage buckets and policies, storage and audit tests.
- Task 3 (done): validated public Supabase env (`src/lib/supabase/public-env.ts`); rejects secret and service-role keys.
- Task 4 (done): `DB tests` workflow (`.github/workflows/db-tests.yml`) starts a throwaway local Supabase stack, applies all migrations and runs `supabase/tests/*.sql`. See `TESTING.md`.
- Open follow-up: pin the Supabase CLI version in `db-tests.yml` (still `latest` until the owner edits the workflow by hand; the integration used for pull requests cannot change workflow files. Use 3.7.0, the version of the last green run).
- Not yet created, by design: invoices, customers, jobs and related tables. They are added in the phases that use them (6, 7, 10), each with its own migration, RLS policies and isolation tests.

## Phase 3 tasks

- Task 1 (done, PR #4): Supabase browser client and server client with unit tests. Public key only.
- Task 2 (done, PR #9): session-refresh proxy (`src/proxy.ts`). To be replaced by Clerk middleware in task 4b.
- Task 3 (done, PR #10): email and password registration, login and `/auth/confirm` on Supabase Auth. To be replaced by Clerk in task 4b.
- Task 4a (done, PR #11): database identifies users by Clerk user id (migration `20261220000001_clerk_user_ids.sql`), tests updated. Clerk development app "Slipbook" created, with `role: authenticated` added to its session token.
- Task 4b step 1 (done): old Supabase-auth pages, actions, `/auth/confirm` and session proxy deleted. `@supabase/ssr` and the Supabase clients remain until step 2.
- Task 4b step 2 (done, PR #12, verified live with real keys): `@clerk/nextjs`, `ClerkProvider`, Clerk middleware, `/sign-in`, `/sign-up`, sign-out via `UserButton`, protected `/dashboard` placeholder guarded by `requireUserId()`, Supabase browser and server clients that send the Clerk token. `@supabase/ssr` removed. Exercised against the real Clerk instance and the Supabase third-party auth link on the dev project (Google sign-up, onboarding, dashboard; three accounts, each seeing only its own business).
- Manual steps for the owner (dashboards, not in code). Clerk under Third-Party Auth and the Vercel keys are done; the last one is still open:
  - Done: Supabase dashboard, Authentication, Third-Party Auth: add Clerk with the Clerk domain `blessed-grouse-4835.clerk.accounts.dev`.
  - Done: Vercel: set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (the secret key comes from the Clerk dashboard and must never be committed).
  - Open: Supabase Authentication settings: turn off new email sign-ups now that Clerk is live.
- Known limitation: with Partial Prerendering a signed-out request to a protected page returns the static shell with status 200 and redirects to sign-in in the stream. No protected content is sent. Route handlers and server actions must return 401 themselves.

## Phase 4 tasks

- Task 1 (done, PR #13): `vendor_categories`, vendor `category_code`, `phone` and `address`, owner edit rights on those columns and `name`, four-argument `create_vendor`, SQL tests.
- Task 2 (done, PR #14): `/onboarding` (business details, then business type), `createBusinessAction`, shared profile validation with E.164 phone normalisation (`src/lib/vendors/profile.ts`), membership lookup (`src/lib/vendors/membership.ts`), dashboard redirect for users with no business. One business per account in V1.
- Task 3 (done, PR #17, test fix PR #18): `/settings` business profile page. Owners edit name, category, phone and address through the audited `update_vendor_profile()` function (migration `20261220000003_update_vendor_profile.sql`); staff see the details read-only. Direct `UPDATE` on `vendors` is revoked from clients. Other settings tabs in the design (Invoice Template, Account Settings, Usage & Plan) are not built yet and are not shown.
- Not started: vendor membership (staff invites, role changes, removal). The roadmap lists staff invite as a missing screen to design first.
- Task 4 audit follow-ups (done): PR #19 adds a partial unique index so one user can own only one business (migration `20261220000005_one_owner_membership.sql`, applied to the dev project, test `vendor_one_owner.sql`); the onboarding action sends a unique violation to the dashboard. PR #20 added `DEPLOYMENT.md` and `API_DOCUMENTATION.md`. PR #21 added Dependabot. PR #28 audit docs cleanup and PR #29 (dashboard shows the real business status) are merged.
- Open follow-up: end-to-end check of `/settings` on live Clerk (owner edit, staff read-only).
- Open follow-up: `vendors.status` is still `pending` for every new business and there is no screen or process to activate one yet (Phase 11, manual pilot activation).

## Phase 5 tasks

- Task 1 (done, PR #30): invoice sample upload. Migration `20261220000006_template_samples.sql`, `/template/sample`, signed-URL upload, byte-level file check, SQL and Vitest tests. Pending vendors may upload; suspended vendors may not.
- Task 1b (done, PR #31): on-screen wording says "invoice", driven by `DOCUMENT_LABEL` in `src/config/brand.ts`. No database renames.
- Groq AI adapter (done, PR #32): `src/integrations/ai`, provider-independent, typed errors, caller-supplied validation.
- Task 2 is split so each piece stays small and reviewable:
  - 2a (done, PR #34): structured template definition (`src/lib/templates/definition.ts`), its validator (`definition-validate.ts`), the JSON Schema for the model (`definition-schema.ts`), the standard fallback template and tests. No AI call, no database change, no new dependency.
  - 2b (done, PR #35): the analysis prompt, `analyseSampleImage` (sends the sample to the adapter with the 2a schema, validates the reply twice, falls back to `FALLBACK_TEMPLATE` on any failure) and the owner-only server action `analyseSampleAction`, which records each run through the 2c functions. HEIC is reported as `unsupported_type`, not converted. No database change and no new dependency. A live call needs `GROQ_API_KEY` in Vercel.
  - 2c (done, PR #33): table for analysis runs, audited functions and SQL test.
  - 2d (done, PR #36): `/template/analyse/[sampleId]`, a read-only list of every recreated element with its source and a "Check this" flag, the standard layout with a plain reason on failure, and the stored result on reload. It is not a rendered, visual preview and the currency cannot be changed yet.
- Next in Phase 5 (each a small task with its own PR):
  - 2e (next): `template_versions` table and the audited `approve_template` function. Database only. Approved versions are immutable, numbered per vendor, one active at a time.
  - 2f: approve screen. Every flagged item must be confirmed before approval.
  - A rendered invoice preview of a template definition (the brief's "digital invoice preview"; also reused by Phase 9 PDF generation).
  - 2g: template editing, including the currency.
  - 2h: template version history.

### What a real invoice looks like (requirements for tasks 2 onward)

Based on a blank invoice book from a pilot-market shop (Eden Kiddies Baby Shop, Abuja):

- Header: business logo or script name, address, phone numbers, email, and a printed serial number (for example No. 0001).
- Customer block: Name, Address, Date. No customer phone field. The customer directory must work from name and address, with phone optional.
- Item table: QTY, DESCRIPTION OF GOODS, RATE, AMOUNT. AMOUNT is split into naira and kobo columns. About 20 fixed ruled rows.
- Footer: TOTAL, "Amount in Words", a fixed returns-policy line, Customer's Signature, printer's line.
- Not present: payment method, tax, discount. These stay optional fields, never required.
- Carbon-copy booklets: photos are often angled or held in a hand, so the sample step should expect skewed images (crop and straighten is a later task).
- "Amount in Words" is a free cross-check on the handwritten total: when the words and the figures disagree, flag the total for vendor verification (Phase 7).
- Template recreation must copy fixed text (returns policy, printer's line) exactly and never invent text or a logo.

## Decisions log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-19 | Repo name `slipbook` | Brand in the design (Receiptly) collides with existing apps; name and logo are config-driven so they can change |
| 2026-12-19 | Email and password login only in V1 | Phone login needs a paid SMS provider; design shows email-or-phone, so the phone option is deferred |
| 2026-12-19 | No Export or Add Customer buttons in V1 | Not in the V1 feature list in the product brief |
| 2026-12-19 | PDF via @react-pdf/renderer | Works on serverless without a headless browser |
| 2026-12-19 | Platform admin is not an RLS role | Admin access goes through the server-side service role with audit logging (Phase 11), so no untested privileged policy exists |
| 2026-12-19 | Audit log has no foreign keys and is append-only | History must survive vendor deletion and cannot be edited, even by the service role |
| 2026-12-19 | ~~Email confirmation required before first login~~ Superseded 2026-12-20 by Clerk | Supabase Auth is no longer the login, so this setting no longer applies; Clerk handles email verification |
| 2026-12-19 | ~~Login shows one generic error for bad credentials~~ Superseded 2026-12-20 by Clerk | The sign-in screen is now Clerk's; its own error behaviour applies |
| 2026-12-20 | Authentication moves from Supabase Auth to Clerk | Owner decision for ready-made, maintained sign-in screens, MFA and bot protection |
| 2026-12-20 | Tenancy stays in our own tables, not Clerk Organizations | One source of truth for isolation; avoids weakening RLS |
| 2026-12-20 | User ids are text Clerk ids with no foreign key | Clerk ids are not UUIDs and Clerk users are not in `auth.users` |
| 2026-12-20 | One business per account in V1 | Keeps onboarding and the dashboard single-workspace; multi-business switching is not in the V1 brief |
| 2026-12-20 | Phone numbers stored as E.164, +234 assumed when no country code is typed | Database constraint requires E.164; pilot market is Nigeria; ambiguous numbers are rejected, not guessed |
| 2026-12-20 | Profile edits go through `update_vendor_profile()`; direct UPDATE on `vendors` revoked | Every edit must leave an audit entry, and clients cannot write `audit_logs`; the function logs field names only, never values |
| 2026-12-20 | One owner membership per user is a database rule | A partial unique index stops extra businesses from double taps or direct calls; staff roles are not limited |
| 2026-12-20 | Pending vendors may upload a template sample; suspended vendors may not | Sample upload is part of onboarding and gives no access to anything else (owner approved) |
| 2026-12-20 | The product handles invoices; screens say "invoice" via `DOCUMENT_LABEL`; database names keep "receipt" | The pilot market uses carbon-copy invoice books (owner shared a real one); renaming tables adds migration risk for no user-facing value |
| 2026-12-20 | The product name is Slipbook; the "Receiptly" name and wording on the design board are replaced | Owner decision. The board's layout, colours and components stay |
| 2026-12-20 | AI provider is Groq behind the adapter, not OpenAI | Owner choice; the adapter keeps the provider replaceable |
| 2026-12-20 | Template definition is generic typed element lists with a `schemaVersion`, per-element provenance and a `sourceRegion`, and `documentType` is always `invoice` | One shop's invoice book is a test fixture, not the model. Versioning lets approved templates be migrated; provenance lets the vendor confirm what the AI was unsure about |
| 2026-12-20 | Template text comes from the sample or a binding, never generated; a logo is only a region of the sample | The brief forbids inventing business details or a logo. The standard fallback template has bindings and no logo |
| 2026-12-20 | Template text may not contain markup or links | It is drawn into PDFs. A printed website address is therefore rejected until a safe link field is added |
| 2026-12-20 | HEIC samples are not converted in task 2b; they are recorded as `unsupported_type` and the standard template is shown | Conversion needs a decoder dependency, and new dependencies need approval. Pending the owner's choice (see Next steps in HANDOFF.md) |
| 2026-12-20 | When the AI provider is not configured, analysis records no run and returns the standard template with `not_configured` | A missing key is a setup problem, not an attempt; it should not use up the per-sample or per-vendor run limit |
| 2026-12-20 | The analysis prompt tells the model to use NGN when no currency is printed | The currency field is required and the pilot market is Nigeria. It is a default, not a reading of the form, so the preview must let the vendor change it |

## Audit follow-ups still open (2026-12-20)

- Protect `main` in GitHub (require a pull request and the `checks` and `db-tests` statuses); turn on secret scanning. Owner action in GitHub settings.
- Turn off new email sign-ups in Supabase Auth. Owner action in the Supabase dashboard.
- `ci.yml` should use `npm ci`, and `db-tests.yml` should pin the CLI. Owner edit by hand (workflow files).
- Security headers (CSP, frame, HSTS, referrer policy) in `next.config.ts`; needs Clerk allowances, so its own task before production.
- Decide before Phase 6 whether there is a per-vendor storage quota (the pending-vendor question is decided: pending vendors may upload samples).
- Close stale pull request #5 (old Phase 2 branch).
- Open Dependabot pull requests #24, #25 and #26. #26 (TypeScript 5.9 to 7.0) is a major jump: merge only after CI and a local build pass.
- Rotate the Groq key that was pasted in chat; set `GROQ_API_KEY` in Vercel (server-side only) and a spend limit in the Groq console before the first live call.
- Apply the sample-upload and analysis-runs migrations to the dev Supabase project and do the live isolation check with a second test account.
- Decide how to handle HEIC samples (convert in the browser, convert on the server, or leave unsupported).
- Merged branches are still listed on GitHub (about 30). Delete the merged ones when convenient.
- CHANGELOG.md has no entry yet for PRs #19 to #21 and the cleanup.

## Screens in the design versus gaps

Covered by the design: welcome, login, register, forgot password, business info, category, sample upload, template analysis, template approval, vendor dashboard, upload, AI processing, review, approved template, PDF invoice, invoice library, invoice detail, customer directory, customer profile, vendor settings, admin dashboard, responsive views. (The board labels these "receipt"; see Document naming in DESIGN_SYSTEM.md.)

Missing and to be designed in the matching phase: email verification, set new password, template editor, upload failure and retry state, duplicate warning, archive, filter panel, template version history, staff invite, admin vendor detail, failed-job detail, audit log, data export and deletion, empty states.

## Out of scope for V1 (do not build)

V2: live digital invoice creation, customer QR confirmation, consent capture, signatures, WhatsApp delivery, product image extraction.
V3: AI advert video, media library, campaigns, recommendations, attribution analytics.
