# Development Roadmap

Rule for every item: BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Repo and design audit, architecture docs, roadmap | Done |
| 1 | Foundation: Next.js scaffold, config, design tokens, shared components, routing, error handling, logging, CI | Done |
| 2 | Database: schema, migrations, tenant model, roles, RLS, storage policies, security tests | Done (tasks 1 to 4) |
| 3 | Auth: register, login, logout, password reset, sessions, protected routes | In progress (tasks 1 to 3 done: clients, session proxy, register and login) |
| 4 | Vendor management: registration, categories, profile, membership, settings | Not started |
| 5 | Template recreation: sample upload, AI analysis, definition, preview, editing, approval, versioning | Not started |
| 6 | Receipt ingestion: upload UI, private storage, validation, jobs, status | Not started |
| 7 | AI extraction: adapter, structured output, validation, uncertainty, duplicates | Not started |
| 8 | Review and approval UI | Not started |
| 9 | PDF generation, preview, download, version preservation | Not started |
| 10 | Receipt and customer libraries | Not started |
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
- Task 4 (done): `DB tests` workflow (`.github/workflows/db-tests.yml`) starts a throwaway local Supabase stack, applies all migrations and runs `supabase/tests/*.sql`. First run on `main` was green (DB tests #1, CI #17, commit d27f138). See `TESTING.md`.
- Open follow-up: pin the Supabase CLI version in `db-tests.yml` (currently `latest`).
- Not yet created, by design: receipts, customers, templates, jobs and related tables. They are added in the phases that use them (5, 6, 7, 10), each with its own migration, RLS policies and isolation tests.

## Phase 3 tasks

- Task 1 (done, PR #4): Supabase browser client (`src/lib/supabase/client.ts`) and server client (`src/lib/supabase/server.ts`) using `@supabase/supabase-js` and `@supabase/ssr`, with unit tests. Public key only; a new server client is created per request.
- Task 2 (done, PR #9): session-refresh proxy (`src/proxy.ts`).
- Task 3 (this PR): email and password registration (`/register`) and login (`/login`), `/auth/confirm` for the emailed link, validation, same-site redirect guard. Email confirmation is required.
- Remaining in this phase: password reset and set-new-password, logout (needs an authenticated page to host it), protected routes and redirect to login.
- Hosted Supabase configuration required for task 3 (dashboard, not in code): turn on "Confirm email"; set Site URL to the production URL; add `<site>/auth/confirm` (and the Vercel preview pattern if previews are used) to Redirect URLs; configure a real SMTP provider before the pilot because the built-in mailer is heavily rate limited.
- Open follow-up: confirm `package-lock.json` includes `@supabase/ssr` and `@supabase/supabase-js`; if not, run `npm install` locally and commit it.

## Decisions log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-19 | Repo name `slipbook` | Brand in the design (Receiptly) collides with existing apps; name and logo are config-driven so they can change |
| 2026-12-19 | Email and password login only in V1 | Phone login needs a paid SMS provider; design shows email-or-phone, so the phone option is deferred |
| 2026-12-19 | No Export or Add Customer buttons in V1 | Not in the V1 feature list in the product brief |
| 2026-12-19 | PDF via @react-pdf/renderer | Works on serverless without a headless browser |
| 2026-12-19 | Platform admin is not an RLS role | Admin access goes through the server-side service role with audit logging (Phase 11), so no untested privileged policy exists |
| 2026-12-19 | Audit log has no foreign keys and is append-only | History must survive vendor deletion and cannot be edited, even by the service role |
| 2026-12-19 | Email confirmation required before first login | Stops registration with an address the person does not own |
| 2026-12-19 | Login shows one generic error for bad credentials | Prevents the form being used to discover which emails have accounts |

## Screens in the design versus gaps

Covered by the design: welcome, login, register, forgot password, business info, category, sample upload, template analysis, template approval, vendor dashboard, upload, AI processing, review, approved template, PDF receipt, receipt library, receipt detail, customer directory, customer profile, vendor settings, admin dashboard, responsive views.

Missing and to be designed in the matching phase: email verification, set new password, template editor, upload failure and retry state, duplicate warning, archive, filter panel, template version history, staff invite, admin vendor detail, failed-job detail, audit log, data export and deletion, empty states.

## Out of scope for V1 (do not build)

V2: live digital receipt creation, customer QR confirmation, consent capture, signatures, WhatsApp delivery, product image extraction.
V3: AI advert video, media library, campaigns, recommendations, attribution analytics.
