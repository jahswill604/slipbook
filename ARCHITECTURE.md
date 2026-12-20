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
| AI | OpenAI vision model behind an adapter | Output validated with Zod |
| PDF | @react-pdf/renderer (server-side) | Avoids headless Chrome on serverless. Revisit if layouts need it |
| Email | Resend | Transactional only |
| Errors | Sentry | Phase 12 or earlier |
| Hosting | Vercel (app), Supabase (data) | Dev, preview, production environments |

The repository was empty at audit time, so this is a greenfield build using the preferred stack.

## 3. Domain modules

Each module owns its tables and exposes a small service interface. Other modules call the interface, not the tables.

1. identity (auth, profiles)
2. platform-admin
3. vendors (profile, category, settings)
4. memberships (roles, permissions)
5. receipts (+ items, images, duplicates)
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

## 5. Planned tables (detailed in DATABASE_SCHEMA.md in Phase 2)

users/profiles, vendors, vendor_members, vendor_settings, receipts, receipt_items, receipt_images, customers, receipt_templates, template_versions, template_assets, extraction_runs, processing_jobs, audit_logs, plans, vendor_subscriptions, usage_records, notification_records, integration_connections.

Each table will be justified with purpose, relationships, indexes and policies. Tables with no V1 use (for example integration_connections) may be deferred.

## 6. Template engine

A template is a versioned JSON document (the `TemplateDefinition` schema): page size, header block (logo, business name, contact), field blocks, item table columns, totals, footer, colours and fonts from a fixed allowed set.

- AI analysis produces a draft `TemplateDefinition` that is validated against the schema.
- If validation fails or confidence is low, the standard fallback template is used.
- The renderer takes `TemplateDefinition + receipt data` and produces HTML preview and PDF. It has no dependency on the AI provider.
- Approved versions are immutable. Each receipt PDF records the template version used, so history is preserved.
- Logos come only from the uploaded sample (cropped by the vendor), never generated.

## 7. Receipt pipeline

1. Client uploads image to a private bucket (signed upload URL, size and type limits, magic-byte check server-side).
2. A `receipts` row and `processing_jobs` row are created in one transaction with an idempotency key.
3. Worker claims the job (visibility timeout), runs extraction through the AI adapter.
4. Output is validated. Fields get a confidence value. Missing fields stay null. Financial fields below threshold are flagged required-review.
5. Duplicate candidates are found by receipt number, date, total and customer similarity, plus an image hash.
6. Status moves to `awaiting_review`. The vendor corrects and approves.
7. PDF generation runs as a second job using the approved template version.
8. Receipt becomes searchable (Postgres full-text plus trigram indexes).

Job states: `queued, processing, succeeded, failed_retryable, failed_permanent`. Retries use backoff with a maximum attempt count, then dead-letter for admin retry.

## 8. AI adapter

```
interface ReceiptExtractor { extract(image, context): Promise<ExtractionResult> }
interface TemplateAnalyzer { analyze(image): Promise<TemplateDraft> }
```

The first implementation targets OpenAI. Prompts instruct the model to return null for anything not visible. Results are Zod-validated. Raw provider responses are stored in `extraction_runs` (without logging customer data to application logs).

## 9. Environments

development (local plus a Supabase dev project), preview (per pull request), production. Secrets live in Vercel and Supabase environment settings, never in the repo.

## 10. Performance targets (to be measured in Phase 12)

- Receipt list p95 under 500 ms for a vendor with 10,000 receipts.
- Upload acknowledged under 2 s after file transfer.
- Extraction job completed within 60 s for 95 percent of images (provider dependent).

These are targets to test, not claims.
