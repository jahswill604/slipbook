# Slipbook Handoff

Single handoff file for any AI or developer continuing this project. Update it, and add a new dated section under "Feature log", after every feature.

## Project idea
Slipbook is a multi-vendor SaaS that turns handwritten and printed invoices (the carbon-copy invoice books used by shops in the pilot market) into searchable digital records. A vendor uploads a sample invoice, AI recreates it as an editable template, the vendor approves it, then every uploaded invoice is extracted, reviewed by the vendor, and turned into a PDF with that template. Pilot: gadget shops in Port Harcourt, Nigeria; the platform must work for any business category. Design source: the "Receiptly" board. The product name is Slipbook (owner decision, 2026-12-20); the board says "receipt", the product says "invoice". See DESIGN_SYSTEM.md, ARCHITECTURE.md, DATABASE_SCHEMA.md and DEVELOPMENT_ROADMAP.md.

## Stack
Next.js (Cache Components), TypeScript, Tailwind, Vitest, Clerk (auth), Supabase Postgres with RLS (tenancy in our own tables), Groq for AI behind a provider-independent adapter, Vercel, GitHub Actions (CI plus DB-tests workflow).

## Where things stand (2026-12-20)
Phases 0 to 3 done. Phase 4: tasks 1 to 3 done (database, onboarding, settings) plus audit follow-ups (PR #28 docs cleanup, PR #29 dashboard status fix); staff membership not started. Phase 5, merged to `main`: task 1 sample upload (PR #30), task 1b invoice wording (PR #31), the Groq AI adapter (PR #32), the analysis-runs table with audited functions and a SQL test (PR #33, task 2c) and the template definition and validator (PR #34, task 2a; merged by the owner, the CI result was not checked in this session). Task 2b (the analysis function and server action, PR #35) and task 2d (the analysis screen, PR #36) are merged; CI `checks` passed on both. Next: 2e (template versions and approval, database only). Open Dependabot pull request: #26 (TypeScript 5.9 to 7.0, needs a build check before merging); #24 and #25 are merged. Stale pull request #5 is still open.

## Feature log

### Phase 5, task 2d: analysis screen (PR #36, merge commit 3e7b4b4)
- Added the page `/template/analyse/[sampleId]` (`src/app/template/analyse/[sampleId]/page.tsx`, `maxDuration = 60` because a Groq call can take up to a minute), the client panel `analyse-panel.tsx`, the read-only `definition-review.tsx`, and a link from `/template/sample` to the screen (`templateAnalysePath` in `src/config/routes.ts`).
- Server logic: `src/lib/templates/review.ts` (`describeDefinition`, `countNeedingConfirmation`, `SOURCE_LABELS`: turns a definition into plain rows), `analysis-messages.ts` (plain wording per failure code, `isAnalysisFailureCode`, `isRetryableFailure`) and `analysis-runs.ts` (`getAnalysisState`: reads the five newest runs of a sample, validates a stored result again before showing it, treats a run left running for more than five minutes as dead, and throws on a query error so an error never looks like "not analysed yet").
- Behaviour: the owner presses Analyse and calls `analyseSampleAction`; staff see "Only the business owner can analyse a sample". The screen lists every recreated element with where it came from (read from the sample, best guess, standard layout) and a "Check this" badge plus a count for anything uncertain. A failed analysis shows the standard layout with a plain-language reason and, where a retry can help, an Analyse again button. The latest stored result is shown again on reload. Text is rendered as plain text. The sample id is checked as a UUID and looked up under Row Level Security, so another business's sample id gives a not-found page.
- Tests: `review.test.ts`, `analysis-messages.test.ts`, `analysis-runs.test.ts`. CI `checks` (lint, typecheck, Vitest, build) passed on the pull request. Commits: `007c885` (screen), `8fad578` (tests).
- Known limits: (1) the screen is a read-only list; there is no rendered, visual invoice preview yet, so the brief's "digital invoice preview" is not met by 2d. It needs its own task before approval is useful to a vendor. (2) The currency is shown with a note that it may be a default, but cannot be changed yet (editing is a later task). (3) No component tests for the page or the panel; it was not exercised on a Vercel preview with a real sample, and no live Groq call has been made. (4) Approval is not built, so nothing from an analysis is used for invoices yet.

### Phase 5, task 2b: analyse a sample with the AI adapter (PR #35, merged)
- Added `src/lib/templates/analysis-prompt.ts` (the instructions sent to the model), `analysis.ts` (`analyseSampleImage`, `prepareSampleImage`, `failureCodeFor`, `fallbackOutcome`), `src/app/template/analysis/actions.ts` (`analyseSampleAction`) and `types.ts`, with `analysis.test.ts` and `actions.test.ts`.
- Flow: owner-only action checks the sample is the caller's and `uploaded`; if no `GROQ_API_KEY` it returns the standard template with failure code `not_configured` and records nothing (no run limit is used); otherwise `begin_template_analysis` opens a run, the file is downloaded from the private bucket, its real bytes are checked, the adapter is called with the prompt, `TEMPLATE_DEFINITION_JSON_SCHEMA` and `validateForAdapter`, the answer is validated a second time, then `complete_template_analysis` stores the definition (success) or `fail_template_analysis` stores a failure code and the caller receives a fresh copy of `FALLBACK_TEMPLATE`.
- Returns `{ ok: true, source: "ai", runId, definition, flaggedKeys }` or `{ ok: true, source: "fallback", runId, failureCode, retryable, definition }` or `{ ok: false, message }`.
- One attempt per call. A vendor who sees a retryable fallback calls it again; the database limits runs (1 running per sample, 5 per sample and 20 per vendor in 24 hours).
- The prompt asks the model to describe the printed layout only and to ignore anything handwritten or typed in by a person, to copy printed text exactly, to use null when unsure, to treat a printed serial number as the `invoice_number` binding and to add a logo only where one is visible.
- Logs hold ids, failure codes and counts only: no file paths, image, template text or model output.
- HEIC decision: HEIC samples are NOT converted. They are recorded as `unsupported_type` and the standard template is returned. Converting needs a decoder dependency, which is a separate task that needs your approval (see Next steps). Most phone browsers already send JPEG for a camera upload, but this is not verified.
- No database change, no new dependency, no screen.
- Tests: written without running them (that session could not clone the repository); CI `checks` passed on PR #35, and all 378 tests pass on `main`. Commits: `dc00e5f` (code), `0df5877` (tests).
- Known limits: (1) nothing called the action when this was written (the 2d screen now does); there is still no live call and no real sample has been analysed. (2) The model could still copy handwritten text into a template text element despite the prompt; the validator cannot tell handwriting from print, so 2d must show every text element for the vendor to confirm before approval. (3) The prompt tells the model to use NGN when no currency is printed. That is a default for the pilot market, not something read from the form, and the preview must let the vendor change it. (4) A Vercel function that waits on Groq can take up to 60 seconds (the adapter timeout); check the page's `maxDuration` when 2d adds the screen. (5) The action is a public endpoint like every server action; it is protected by sign-in, the owner check and the database. (6) `loadOwner` is repeated from the sample upload actions (about 15 lines) to avoid refactoring working code; merge them later if a third caller appears.
- Owner actions still needed before a live call: rotate the Groq key pasted in chat, set `GROQ_API_KEY` in Vercel (server only), set a Groq spend limit, apply the sample-upload and analysis-runs migrations to the dev Supabase project.

### Phase 5, task 2a: template definition and validator (PR #34)
- Added `src/lib/templates/definition.ts` (types, limits, constants, `pageSizeMm`, `FALLBACK_TEMPLATE`), `definition-validate.ts` (`validateTemplateDefinition`, `validateForAdapter`, `cleanText`), `definition-schema.ts` (JSON Schema for the model) and `definition.test.ts`.
- Generic by design: header, customer fields, table columns, totals and footer are lists of typed elements with unique keys. Money columns can be split into major and minor units (`splitMinorUnit`, for naira and kobo). `schemaVersion` is 1; `documentType` must be `invoice` (a printed title such as "Sales Receipt" is just text as seen).
- Never invent: text is copied as seen or comes from a `binding` (vendor name, address, phone, email, invoice number); a logo must be `seen` with a `sourceRegion` in the sample. Every element has provenance (source, confidence, needsConfirmation, sourceRegion). Low confidence or `inferred` forces `needsConfirmation` and the key is returned in `flaggedKeys`.
- Validator rules: rebuilds from known fields only, rejects out-of-range regions, bad hex colours, oversize lists, duplicate or badly formed keys, column widths that do not add up to 1 (tolerance 0.02), markup characters and links in text, more than 60 elements; strips control and invisible characters; null counts as absent; issue messages never contain the offending value. Page: A4 or A5, portrait or landscape, or a custom size between 80 and 420 mm.
- `FALLBACK_TEMPLATE` is a validated standard layout with no logo and no business details (bindings only), for when the AI cannot recreate a sample.
- Docs: ARCHITECTURE.md (stack row for AI, section 6 template engine, section 8 adapter, invoice wording), DEVELOPMENT_ROADMAP.md (Phase 5 status, 2a to 2d split, decisions, open follow-ups).
- No database change, no new dependency, no Groq call, no screen.
- Known limits: a printed website address in sample text is rejected (no safe link field yet); the column-width tolerance test is weak (it only checks a +0.01 difference) and can be tightened; `needsConfirmation` is forced in the validator but the preview screen that shows it is task 2d.

### AI adapter with Groq (PR #32)
- Added `src/integrations/ai`: `AiProvider` interface with typed results and error codes (`types.ts`), Groq implementation (`groq.ts`, default model `qwen/qwen3.8-27b`, JSON Schema mode non-strict, reasoning off, 60 s timeout, JPEG/PNG/WebP up to 14 MB), config reader (`config.ts`) and `createAiProvider()` (`index.ts`, returns `not_configured` without `GROQ_API_KEY`).
- Output is untrusted: the caller supplies a `validate` function; failures become typed errors (`schema_mismatch`, `invalid_json`, and so on), never guessed data. Error messages never contain the key, the image or model output.
- No new dependencies (Zod is not installed). No database change. `.env.example` and `INTEGRATIONS.md` say Groq.
- Tests: 19 Vitest tests (mocked fetch).
- Not done: no live Groq call yet. HEIC samples must be converted to JPEG before analysis (the upload accepts HEIC, the adapter does not).
- Owner actions: rotate the Groq key that was pasted in chat; add the new key as `GROQ_API_KEY` in Vercel (server-side, never `NEXT_PUBLIC_`); set a spend limit in the Groq console; approve Groq billing before production.

### Phase 5, task 2c: analysis runs table (PR #33)
- Migration, audited functions and SQL test for storing each template analysis run. See the pull request and DATABASE_SCHEMA.md for the exact objects.

### Phase 5, task 1b: invoice wording (PR #31)
- The owner showed a real blank invoice book from the pilot market; the product handles invoices, not receipts. `DOCUMENT_LABEL` (`invoice` / `invoices`) in `src/config/brand.ts` is the one place the on-screen word comes from. Used by the sample page, uploader, server action messages and the dashboard link. Brand tagline default is "AI invoice digitisation for businesses".
- No database change: tables and functions keep their `receipt` names (internal only).
- Limitation: sentences use "an invoice", so a label starting with a consonant would need the article handled when the label is made configurable per vendor.

### Phase 5, task 1: invoice sample upload (PR #30)
- Migration `20261220000006_template_samples.sql`: table `receipt_template_samples` (forced RLS, members read their own vendor's rows, no client writes), four audited functions (`begin_`, `complete_`, `reject_` and `remove_template_sample...`), and a storage delete policy that lets the owner delete only pending, rejected or removed sample files. Limit of 5 live samples per vendor. Pending vendors may upload (decision approved by the owner); suspended vendors are blocked.
- App: `/template/sample` (camera, gallery, file, preview, progress, retry), linked from the dashboard. Server actions in `src/app/template/sample/actions.ts` create the record and a signed upload URL; the browser uploads straight to private storage; the server then checks the real file bytes (JPEG, PNG, WebP, HEIC), size and type before accepting. Vendor id always comes from the caller's own membership.
- Tests: SQL file `supabase/tests/template_samples.sql` and Vitest tests for the actions.
- Not done: live check on the dev Supabase project (apply the migration, upload a real photo on the preview URL, confirm another test account cannot see it).

### Phase 4, task 2: business onboarding (PR #14, merge commit 6a99521)
- `/onboarding` form (business name, category, phone, address) calls `create_vendor(name, category_code, phone, address)` with the signed-in user's Clerk token. `/dashboard` redirects users with no business to `/onboarding`.
- Verified live on the dev Supabase project: Google sign-up, landing on `/dashboard`, redirect to onboarding, vendor plus owner membership plus one `vendor.created` audit entry per vendor, three accounts with three separate vendors, and the owner confirmed in the app that each account sees only its own business.
- Config (Vercel, all targets, no secrets in code): Supabase URL and publishable key, Clerk after-sign-in and after-sign-up redirects set to `/dashboard`. Clerk added under Supabase Third-Party Auth by the owner.
- Lessons: `NEXT_PUBLIC_` variables are baked in at build time, so a change needs a redeploy. Previews and production are separate; confirm which URL the owner is testing.
- Test data: three test vendors exist in the dev database.

## Next steps
1. Owner actions: protect `main` and turn on secret scanning (GitHub); turn off Supabase email sign-ups; edit `ci.yml` to use `npm ci` and `db-tests.yml` to pin the Supabase CLI to 3.7.0 (workflow files cannot be changed through the pull request integration).
2. Close stale PR #5. Check Dependabot PR #26 (TypeScript 5.9 to 7.0): merge only after a branch passes lint, typecheck and build.
3. Apply the sample-upload and analysis-runs migrations to the dev Supabase project and do the live isolation check; then try the 2d screen on a Vercel preview with a real sample (needs `GROQ_API_KEY`, see the 2b owner actions).
4. Task 2e: `template_versions` table and the audited `approve_template` function (database only, no screen). Then 2f approve screen (flagged items confirmed first), a rendered invoice preview, 2g editing (including currency) and 2h version history.
5. Decide on HEIC: either convert in the browser before upload or on the server (both need a decoder dependency and your approval), or leave HEIC unsupported and tell the vendor to choose JPEG or PNG.
6. The security headers task before production.
7. Keep CHANGELOG.md and DEVELOPMENT_ROADMAP.md current.

## How to work the same way
- Cycle for every small feature: PLAN, IMPLEMENT, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL. Use a branch and a pull request, as in the repo history.
- Never commit secrets or customer documents. Never weaken tenant isolation. Never invent invoice data with AI. No fake or non-functional controls. No paid services or destructive migrations without owner approval.
- Never claim a feature works without running it. If the tools in use cannot run tests, say so and rely on CI.
- Manage token credit: read only the files needed, make small edits, avoid re-reading unchanged files, keep replies short. Other AI agents must do the same.
- After every feature, attach this handoff as a downloadable file in the chat (the owner cannot view GitHub files in the chat), and push the updated file to this repo.
- Teaching, if the owner asks to learn: use /course-builder, show every new import, tag and file path in the main lesson, explain best practice and why.
