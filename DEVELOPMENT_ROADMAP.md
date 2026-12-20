# Development Roadmap

Rule for every item: BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Repo and design audit, architecture docs, roadmap | Done |
| 1 | Foundation: Next.js scaffold, config, design tokens, shared components, routing, error handling, logging, CI | Done |
| 2 | Database: schema, migrations, tenant model, roles, RLS, storage policies, security tests | Done (tasks 1 to 4) |
| 3 | Auth with Clerk: sign-in, sign-up, logout, password reset, sessions, protected routes | In progress (tasks 1 to 3 done; task 4a database for Clerk ids done; task 4b app integration next) |
| 4 | Vendor management: registration, categories, profile, membership, settings | In progress (tasks 1 to 3 done: database, onboarding screens, profile and settings; staff membership not started) |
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
- Task 4 (done): `DB tests` workflow (`.github/workflows/db-tests.yml`) starts a throwaway local Supabase stack, applies all migrations and runs `supabase/tests/*.sql`. See `TESTING.md`.
- Open follow-up: pin the Supabase CLI version in `db-tests.yml` (currently `latest`).
- Not yet created, by design: receipts, customers, templates, jobs and related tables. They are added in the phases that use them (5, 6, 7, 10), each with its own migration, RLS policies and isolation tests.

## Phase 3 tasks

- Task 1 (done, PR #4): Supabase browser client and server client with unit tests. Public key only.
- Task 2 (done, PR #9): session-refresh proxy (`src/proxy.ts`). To be replaced by Clerk middleware in task 4b.
- Task 3 (done, PR #10): email and password registration, login and `/auth/confirm` on Supabase Auth. To be replaced by Clerk in task 4b.
- Task 4a (this PR): database identifies users by Clerk user id (migration `20261220000001_clerk_user_ids.sql`), tests updated. Clerk development app "Slipbook" created, with `role: authenticated` added to its session token.
- Task 4b step 1 (done): old Supabase-auth pages, actions, `/auth/confirm` and session proxy deleted. `@supabase/ssr` and the Supabase clients remain until step 2.
- Task 4b step 2 (done, awaiting owner test with real keys): `@clerk/nextjs`, `ClerkProvider`, Clerk middleware, `/sign-in`, `/sign-up`, sign-out via `UserButton`, protected `/dashboard` placeholder guarded by `requireUserId()`, Supabase browser and server clients that send the Clerk token. `@supabase/ssr` removed. Not yet exercised against a real Clerk instance or the Supabase third-party auth link.
- Manual steps for the owner (dashboards, not in code):
  - Supabase dashboard, Authentication, Third-Party Auth: add Clerk with the Clerk domain `blessed-grouse-4835.clerk.accounts.dev`.
  - Vercel: set `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` (the secret key comes from the Clerk dashboard and must never be committed).
  - Supabase Authentication settings: turn off new email sign-ups once Clerk is live.
- Open follow-up: sign-in and RLS through the Clerk token must be tested end to end once the manual steps above are done (sign up, open `/dashboard`, call `create_vendor` as that user).
- Known limitation: with Partial Prerendering a signed-out request to a protected page returns the static shell with status 200 and redirects to sign-in in the stream. No protected content is sent. Route handlers and server actions must return 401 themselves.

## Phase 4 tasks

- Task 1 (done, PR #13): `vendor_categories`, vendor `category_code`, `phone` and `address`, owner edit rights on those columns and `name`, four-argument `create_vendor`, SQL tests.
- Task 2 (done, PR #14): `/onboarding` (business details, then business type), `createBusinessAction`, shared profile validation with E.164 phone normalisation (`src/lib/vendors/profile.ts`), membership lookup (`src/lib/vendors/membership.ts`), dashboard redirect for users with no business. One business per account in V1.
- Task 3 (done, this PR): `/settings` business profile page. Owners edit name, category, phone and address through the audited `update_vendor_profile()` function (migration `20261220000003_update_vendor_profile.sql`); staff see the details read-only. Direct `UPDATE` on `vendors` is revoked from clients. Other settings tabs in the design (Receipt Template, Account Settings, Usage & Plan) are not built yet and are not shown.
- Not started: vendor membership (staff invites, role changes, removal). The roadmap lists staff invite as a missing screen to design first.
- Open follow-up: end-to-end check on live Clerk (sign up, onboarding, dashboard, settings), same as the Phase 3 follow-up.
- Open follow-up: `vendors.status` is still `pending` for every new business and there is no screen or process to activate one yet (Phase 11, manual pilot activation).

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
| 2026-12-20 | Authentication moves from Supabase Auth to Clerk | Owner decision for ready-made, maintained sign-in screens, MFA and bot protection |
| 2026-12-20 | Tenancy stays in our own tables, not Clerk Organizations | One source of truth for isolation; avoids weakening RLS |
| 2026-12-20 | User ids are text Clerk ids with no foreign key | Clerk ids are not UUIDs and Clerk users are not in `auth.users` |
| 2026-12-20 | One business per account in V1 | Keeps onboarding and the dashboard single-workspace; multi-business switching is not in the V1 brief |
| 2026-12-20 | Phone numbers stored as E.164, +234 assumed when no country code is typed | Database constraint requires E.164; pilot market is Nigeria; ambiguous numbers are rejected, not guessed |
| 2026-12-20 | Profile edits go through `update_vendor_profile()`; direct UPDATE on `vendors` revoked | Every edit must leave an audit entry, and clients cannot write `audit_logs`; the function logs field names only, never values |

## Screens in the design versus gaps

Covered by the design: welcome, login, register, forgot password, business info, category, sample upload, template analysis, template approval, vendor dashboard, upload, AI processing, review, approved template, PDF receipt, receipt library, receipt detail, customer directory, customer profile, vendor settings, admin dashboard, responsive views.

Missing and to be designed in the matching phase: email verification, set new password, template editor, upload failure and retry state, duplicate warning, archive, filter panel, template version history, staff invite, admin vendor detail, failed-job detail, audit log, data export and deletion, empty states.

## Out of scope for V1 (do not build)

V2: live digital receipt creation, customer QR confirmation, consent capture, signatures, WhatsApp delivery, product image extraction.
V3: AI advert video, media library, campaigns, recommendations, attribution analytics.
