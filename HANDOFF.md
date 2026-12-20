# Slipbook Handoff

Single handoff file for any AI or developer continuing this project. Update it, and add a new dated section under "Feature log", after every feature.

## Project idea
Slipbook is a multi-vendor SaaS that turns handwritten and printed invoices (the carbon-copy invoice books used by shops in the pilot market) into searchable digital records. A vendor uploads a sample invoice, AI recreates it as an editable template, the vendor approves it, then every uploaded invoice is extracted, reviewed by the vendor, and turned into a PDF with that template. Pilot: gadget shops in Port Harcourt, Nigeria; the platform must work for any business category. Design source: the "Receiptly" board (brand and logo are config-driven, the product name is Slipbook; the board says "receipt", the product says "invoice"). See DESIGN_SYSTEM.md, ARCHITECTURE.md, DATABASE_SCHEMA.md and DEVELOPMENT_ROADMAP.md.

## Stack
Next.js (Cache Components), TypeScript, Tailwind, Vitest, Clerk (auth), Supabase Postgres with RLS (tenancy in our own tables), Vercel, GitHub Actions (CI plus DB-tests workflow).

## Where things stand (2026-12-20)
Phases 0 to 3 done. Phase 4: tasks 1 to 3 done (database, onboarding, settings) plus audit follow-ups (one owner per user in the database, deployment and API docs, Dependabot; the dashboard status fix is on a branch awaiting its pull request). Staff membership not started. Phase 5: task 1 (invoice sample upload) is built on branch `feat/phase-5-sample-upload`; task 1b (invoice wording) is built on branch `feat/phase-5-invoice-wording`, which is stacked on task 1. Both await pull request checks and owner approval. Next: Phase 5, task 2, AI analysis of the sample (the Groq AI adapter is built on branch `feat/groq-ai-adapter`, awaiting pull request checks and approval).

## Feature log

### AI adapter with Groq (branch feat/groq-ai-adapter)
- Added `src/integrations/ai`: `AiProvider` interface with typed results and error codes (`types.ts`), Groq implementation (`groq.ts`, default model `qwen/qwen3.8-27b`, JSON Schema mode non-strict, reasoning off, 60 s timeout, JPEG/PNG/WebP up to 14 MB), config reader (`config.ts`) and `createAiProvider()` (`index.ts`, returns `not_configured` without `GROQ_API_KEY`).
- Output is untrusted: the caller supplies a `validate` function; failures become typed errors (`schema_mismatch`, `invalid_json`, and so on), never guessed data. Error messages never contain the key, the image or model output.
- No new dependencies (Zod is not installed; plug it into `validate` later). No database change. `.env.example` and `INTEGRATIONS.md` now say Groq instead of OpenAI; `ARCHITECTURE.md` still mentions OpenAI and Zod and should be updated when Phase 5 task 2 lands.
- Tests: 19 new Vitest tests (mocked fetch). Locally: 214 tests pass, lint and type-check clean. CI result comes from the pull request.
- Not done: no live Groq call yet. HEIC samples must be converted to JPEG before analysis (the upload accepts HEIC, the adapter does not).
- Owner actions: rotate the Groq key that was pasted in chat; add the new key as `GROQ_API_KEY` in Vercel (server-side, never `NEXT_PUBLIC_`); set a spend limit in the Groq console; approve Groq billing before production.

### Phase 5, task 1b: invoice wording (branch feat/phase-5-invoice-wording)
- The owner showed a real blank invoice book from the pilot market; the product handles invoices, not receipts. `DOCUMENT_LABEL` (`invoice` / `invoices`) in `src/config/brand.ts` is the one place the on-screen word comes from. Used by the sample page, uploader, server action messages and the dashboard link. Brand tagline default is now "AI invoice digitisation for businesses".
- No database change: tables and functions keep their `receipt` names (internal only).
- Docs: README, DESIGN_SYSTEM (Document naming), DEVELOPMENT_ROADMAP (Phase 5 tasks, invoice field requirements, decisions log).
- Tests: `brand.test.ts` updated for the new tagline and the label. Existing action tests assert only on owner, suspended, limit and size wording, so they are unaffected. Results come from CI on the pull request.
- Limitation: sentences use "an invoice", so a label starting with a consonant would need the article handled when the label is made configurable per vendor.

### Phase 5, task 1: invoice sample upload (branch feat/phase-5-sample-upload)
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
3. Review and merge the Phase 5 task 1 pull request, then the task 1b pull request; apply the migration to the dev Supabase project and do the live check.
4. Security headers task, then Phase 5 task 2 (AI analysis of the sample). Read "What a real invoice looks like" in DEVELOPMENT_ROADMAP.md first.
5. Keep CHANGELOG.md and DEVELOPMENT_ROADMAP.md current.

## How to work the same way
- Cycle for every small feature: PLAN, IMPLEMENT, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL. Use a branch and a pull request, as in the repo history.
- Never commit secrets or customer documents. Never weaken tenant isolation. Never invent invoice data with AI. No fake or non-functional controls. No paid services or destructive migrations without owner approval.
- Manage token credit: read only the files needed, make small edits, avoid re-reading unchanged files, keep replies short. Other AI agents must do the same.
- After every feature, attach this handoff as a downloadable file in the chat (the owner cannot view GitHub files in the chat), and push the updated file to this repo.
- Teaching, if the owner asks to learn: use /course-builder, show every new import, tag and file path in the main lesson, explain best practice and why.
