# Architecture

Status: proposed in Phase 0, pending approval of each phase.

## 1. Principles

1. Modular monolith. No microservices.
2. Tenant isolation is enforced in the database (RLS), not in the UI.
3. AI assists and never silently invents data. Humans approve uncertain fields.
4. Long-running work (AI, PDF) runs in background workers, never in a user request.
5. Templates are structured data, independent of any AI provider.
6. Integrations sit behind interfaces so providers can be swapped.

## 2. Stack

| Layer | Choice | Notes |
|---|---|---|
| Frontend | Next.js (App Router), React, TypeScript, Tailwind | Mobile-first |
| Database | Supabase Postgres | RLS on every vendor-owned table |
| Auth | Clerk | Email and password for V1 (phone login deferred, see roadmap decisions). Supabase accepts the Clerk session token as a third-party auth provider, so RLS sees the Clerk user id |
| Files | Supabase Storage | Private buckets, signed URLs only |
| Jobs | Supabase Queues (pgmq) plus a worker route/Edge Function | Retries, visibility timeout, dead-letter |
| AI | Groq vision model behind an adapter (`src/integrations/ai`) | The model's output is untrusted. The caller's `validate` function checks it. Validators are hand-written for now; no schema library is installed |
| PDF | @react-pdf/renderer (server-side) | Avoids headless Chrome on serverless. Revisit if layouts need it |
| Email | Resend | Transactional only |
| Errors | Sentry | Phase 12 or earlier |
| Hosting | Vercel (app), Supabase (data) | Dev, preview, production environments |

Built from scratch on this stack. Clerk (auth) and Groq (AI) replace the Supabase Auth and OpenAI choices in the original brief; see the decisions log in DEVELOPMENT_ROADMAP.md.

## 3. Domain modules

Each module owns its tables and exposes a small service interface. Other modules call the interface, not the tables.

1. identity (auth, profiles)
2. platform-admin
3. vendors (profile, category, settings)
4. memberships (roles, permissions)
5. invoices (+ items, images, duplicates). Database objects still use the older `receipt` names.
6. documents (file storage, signed URLs)
7. extraction (AI adapter, runs, validation)
8. templates (definition schema, versions, assets, preview)
9. pdf (renderer)
10. customers
11. usage (plans, quotas, usage records)
12. audit
13. notifications
14. jobs (queue, retries, status)
15. integrations (provider interfaces)

## 4. Multi-tenancy

- Every vendor-owned row has `vendor_id NOT NULL` with a foreign key to `vendors`.
- RLS policies check membership via a `SECURITY DEFINER` helper such as `is_vendor_member(vendor_id)` and role helpers for write access.
- Storage paths are `vendor_id/...` with storage policies matching the same membership check.
- Platform admin is a separate role. Admin reads of vendor data are logged to `audit_logs`.
- The service-role key exists only in server code and workers, never in browser bundles.
- Automated tests (Phase 2) must prove a user in vendor A cannot select, insert, update or delete vendor B rows, including through storage.

## 5. Planned tables (detailed in DATABASE_SCHEMA.md)

users/profiles, vendors, vendor_members, vendor_settings, invoices, invoice_items, invoice_images, customers, invoice templates, template_versions, template_assets, extraction_runs, processing_jobs, audit_logs, plans, vendor_subscriptions, usage_records, notification_records, integration_connections.

Each table will be justified with purpose, relationships, indexes and policies. Tables with no V1 use (for example integration_connections) may be deferred.

## 6. Template engine

A template is a versioned JSON document, the `TemplateDefinition` (`src/lib/templates/definition.ts`, schema version 1). It has no dependency on the AI provider, the database or any screen.

- **Generic, not one shop's layout.** Header lines, customer fields, item-table columns and total lines are lists of typed elements, each with a unique `key`. A column can be a money column printed as two columns (for example naira and kobo) through `splitMinorUnit`; a vendor with one amount column, tax or discount uses the same schema.
- **Document type is always `invoice`.** A printed title such as "Sales Receipt" is stored as text exactly as seen.
- **Never invent.** Text is copied as seen, or comes from a `binding` (vendor name, address, phone, email, invoice number) filled in at render time. A logo is a marked region of the sample, never generated.
- **Provenance on every element.** `source` (seen, inferred, fallback), `confidence`, `needsConfirmation` and a `sourceRegion` that points into the sample image. Low confidence or `inferred` forces `needsConfirmation`, so the vendor reviews it.
- **Page.** A preset (A4 or A5, portrait or landscape) or a bounded custom size in millimetres. Positions are fractions between 0 and 1.
- **Validation** (`definition-validate.ts`) rebuilds the definition from known fields only, rejects out-of-range numbers, bad colours, oversize lists, duplicate keys, markup and links in text, strips control and invisible characters, and returns field-level issues that never contain the offending value. It plugs into the AI adapter's `validate` hook. `definition-schema.ts` holds the JSON Schema sent to the model; it guides the model and is not a security check.
- **Fallback.** `FALLBACK_TEMPLATE` is a validated standard layout with no logo and no business details (bindings only). It is used when the AI cannot recreate a sample.
- **Versions.** Every definition carries `schemaVersion` so older approved templates can be migrated. Approved versions are immutable, and each invoice PDF records the template version used.

The renderer takes `TemplateDefinition + invoice data` and produces an HTML preview and a PDF.

## 7. Invoice pipeline

1. Client uploads image to a private bucket (signed upload URL, size and type limits, magic-byte check server-side).
2. An invoice row and `processing_jobs` row are created in one transaction with an idempotency key.
3. Worker claims the job (visibility timeout), runs extraction through the AI adapter.
4. Output is validated. Fields get a confidence value. Missing fields stay null. Financial fields below threshold are flagged required-review.
5. Duplicate candidates are found by invoice number, date, total and customer similarity, plus an image hash.
6. Status moves to `needs_review`. The vendor corrects and approves.
7. PDF generation runs as a second job using the approved template version.
8. The invoice becomes searchable (Postgres full-text plus trigram indexes).

Job states: `queued, processing, succeeded, failed_retryable, failed_permanent`. Retries use backoff with a maximum attempt count, then dead-letter for admin retry.

## 8. AI adapter

```
interface AiProvider { extractStructured<T>(request): Promise<AiResult<T>> }
```

The first implementation is Groq (`src/integrations/ai/groq.ts`). Prompts instruct the model to return null for anything not visible; the template validator treats null as absent. Output is checked by the caller's `validate` function (for templates, `validateForAdapter`). Failures are typed errors, never guessed data. Raw provider responses are stored in the analysis-runs table without logging customer data to application logs.

## 9. Environments

development (local plus a Supabase dev project), preview (per pull request), production. Secrets live in Vercel and Supabase environment settings, never in the repo.

## 10. Performance targets (to be measured in Phase 12)

- Invoice list p95 under 500 ms for a vendor with 10,000 invoices.
- Upload acknowledged under 2 s after file transfer.
- Extraction job completed within 60 s for 95 percent of images (provider dependent).

These are targets to test, not claims.
