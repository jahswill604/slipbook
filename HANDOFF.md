# Slipbook Handoff

Single handoff file for any AI or developer continuing this project. Update it, and add a new dated section under "Feature log", after every feature.

## Project idea
Slipbook is a multi-vendor SaaS that turns handwritten and printed receipts into searchable digital records. A vendor uploads a sample receipt, AI recreates it as an editable template, the vendor approves it, then every uploaded receipt is extracted, reviewed by the vendor, and turned into a PDF with that template. Pilot: gadget shops in Port Harcourt, Nigeria; the platform must work for any business category. Design source: the "Receiptly" board (brand and logo are config-driven, the product name is Slipbook). See DESIGN_SYSTEM.md, ARCHITECTURE.md, DATABASE_SCHEMA.md and DEVELOPMENT_ROADMAP.md.

## Stack
Next.js (Cache Components), TypeScript, Tailwind, Vitest, Clerk (auth), Supabase Postgres with RLS (tenancy in our own tables), Vercel, GitHub Actions (CI plus DB-tests workflow).

## Where things stand (2026-12-20)
Phases 0 to 3 done. Phase 4: tasks 1 to 3 done (database, onboarding, settings) plus audit follow-ups (one owner per user in the database, deployment and API docs, Dependabot; the dashboard status fix is on a branch awaiting its pull request). Staff membership not started. Phase 5, task 1 (receipt sample upload) is built on branch `feat/phase-5-sample-upload` and awaiting its pull request checks and owner approval. Next: Phase 5, task 2, AI analysis of the sample.

## Feature log

### Phase 5, task 1: receipt sample upload (branch feat/phase-5-sample-upload)
- Migration `20261220000006_template_samples.sql`: table `receipt_template_samples` (forced RLS, members read their own vendor's rows, no client writes), four audited functions (`begin_`, `complete_`, `reject_` and `remove_template_sample...`), and a storage delete policy that lets the owner delete only pending, rejected or removed sample files. Limit of 5 live samples per vendor. Pending vendors may upload (decision approved by the owner); suspended vendors are blocked.
- App: `/template/sample` (camera, gallery, file, preview, progress, retry), linked from the dashboard. Server actions in `src/app/template/sample/actions.ts` create the record and a signed upload URL; the browser uploads straight to private storage; the server then checks the real file bytes (JPEG, PNG, WebP, HEIC), size and type before accepting. Vendor id always comes from the caller's own membership.
- Tests: SQL file `supabase/tests/template_samples.sql` (cross-vendor isolation, staff read-only, suspended block, limit, idempotency, storage cleanup policy) and Vitest tests for the actions. Results come from CI on the pull request.
- Not done: live check on the dev Supabase project (apply the migration, upload a real photo on the preview URL, confirm another test account cannot see it). No AI is called yet.

### Phase 4, task 2: business onboarding (PR #14, merge commit 6a99521)
- `/onboarding` form (business name, category, phone, address) calls `create_vendor(name, category_code, phone, address)` with the signed-in user's Clerk token. `/dashboard` redirects users with no business to `/onboarding`.
- Verified live on the dev Supabase project: Google sign-up, landing on `/dashboard`, redirect to onboarding, vendor plus owner membership plus one `vendor.created` audit entry per vendor, three accounts with three separate vendors, and the owner confirmed in the app that each account sees only its own business.
- Config (Vercel, all targets, no secrets in code): Supabase URL and publishable key, Clerk after-sign-in and after-sign-up redirects set to `/dashboard`. Clerk added under Supabase Third-Party Auth by the owner.
- Lessons: `NEXT_PUBLIC_` variables are baked in at build time, so a change needs a redeploy. Previews and production are separate; confirm which URL the owner is testing.
- Test data: three test vendors exist in the dev database.

## Next steps
1. Owner actions: protect `main` and turn on secret scanning (GitHub); turn off Supabase email sign-ups; edit `ci.yml` to use `npm ci` and `db-tests.yml` to pin the Supabase CLI to 3.7.0 (workflow files cannot be changed through the pull request integration).
2. Close stale PR #5.
3. Review and merge the Phase 5 task 1 pull request, then apply the migration to the dev Supabase project and do the live check.
4. Security headers task, then Phase 5 task 2 (AI analysis of the sample).
5. Keep CHANGELOG.md and DEVELOPMENT_ROADMAP.md current.

## How to work the same way
- Cycle for every small feature: PLAN, IMPLEMENT, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL. Use a branch and a pull request, as in the repo history.
- Never commit secrets or customer receipts. Never weaken tenant isolation. Never invent receipt data with AI. No fake or non-functional controls. No paid services or destructive migrations without owner approval.
- Manage token credit: read only the files needed, make small edits, avoid re-reading unchanged files, keep replies short. Other AI agents must do the same.
- After every feature, attach this handoff as a downloadable file in the chat (the owner cannot view GitHub files in the chat), and push the updated file to this repo.
- Teaching, if the owner asks to learn: use /course-builder, show every new import, tag and file path in the main lesson, explain best practice and why.
