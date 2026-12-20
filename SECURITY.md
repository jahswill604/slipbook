# Security

Status: Phase 0 threat model and planned controls. Controls are marked implemented only when tested.

## Top risks

| Risk | Planned control |
|---|---|
| Cross-tenant data access (IDOR) | RLS on every vendor table, membership helper functions, automated isolation tests, UUID primary keys |
| Public exposure of receipt images or PDFs | Private buckets, short-lived signed URLs, storage policies keyed by vendor_id path prefix |
| Leaked service-role key | Server and worker environments only, never in client bundles, secret scanning in CI |
| Malicious uploads | Size limit, allowed types (JPEG, PNG, HEIC, PDF), magic-byte check, re-encode images, no execution of uploads |
| Prompt injection via receipt text | Treat OCR text as data, strict JSON schema output, never pass model output to tools or queries unvalidated |
| AI hallucinated values | Null for unseen fields, confidence flags, mandatory human approval for financial fields |
| Privilege escalation | Role checks server-side, separate platform-admin role, least-privilege database grants |
| Abuse and brute force | Rate limiting on auth and upload endpoints, per-vendor usage quotas |
| Sensitive data in logs | Structured logging with redaction, no customer names, phones or emails in logs |
| Webhook spoofing (future) | Signature verification before any processing |

## Authentication and sessions

- Users sign in with Clerk. The Supabase clients send the Clerk session token, so Row Level Security evaluates the real user (`current_user_id()` reads the token's `sub`).
- `src/proxy.ts` only makes the session available. It never decides access. Every protected page, route handler and server action must call `requireUserId()` (`src/lib/auth/session.ts`). A check in a layout alone is not enough.
- `CLERK_SECRET_KEY` is server-only and must never be prefixed `NEXT_PUBLIC_`. CI uses format-valid placeholder keys, not real ones.
- Known limitation: signed-out requests to a protected page get the static shell with status 200 and a streamed redirect (Partial Prerendering). No protected content is sent. API routes and server actions must return 401 themselves.
- Not yet verified with a real Clerk instance. Supabase's own email sign-up must be switched off once Clerk is live (see the roadmap).

## Business profile edits (implemented, Phase 4 task 3)

- Signed-in users have no direct `UPDATE` privilege on `public.vendors`. It was revoked so that every profile edit goes through `update_vendor_profile()` and leaves an audit entry. The `vendors_update_owner` RLS policy stays as defence in depth but cannot be used by clients without the privilege.
- `update_vendor_profile()` is `SECURITY DEFINER` with an empty `search_path`, executable by `authenticated` only (not `anon`, not `public`). It checks in this order: signed in (28000), caller owns the vendor (42501), valid input (22023), vendor not suspended (55000).
- A suspended vendor cannot edit its profile. This is enforced in the database, not only in the UI, because suspension is a platform-admin decision. Staff and other vendors still get the ownership refusal, so the status of someone else's vendor is never revealed.
- Each change writes a `vendor.profile_updated` entry to `audit_logs` listing the changed field names only (`name`, `category`, `phone`, `address`), never the values. Saving without changes writes nothing.
- The server action takes the vendor from the caller's own membership and ignores any vendor id in the form.
- Tests: `supabase/tests/vendor_settings.sql` and `supabase/tests/vendor_suspended.sql` (database), `src/app/settings/actions.test.ts` (action).

## Logging rules and known limitation

- Use `getLogger()` from `src/lib/logger.ts`. It redacts by key name (customer, phone, email, address, token, password, authorization and similar) and logs only the type of an `Error`, never its message.
- Log identifiers (vendor id, receipt id, job id), counts and status. Never log receipt text, OCR output or customer fields.
- Unhandled server errors are logged by `src/instrumentation.ts` with type, digest, route and method only. Query strings and headers are excluded.
- Known limitation: Next.js also prints unhandled server errors, including their message, to stderr on its own, and that output bypasses our logger. Therefore never put customer data, credentials or extracted receipt text in the message of a thrown `Error`; use ids. Verified on 2026-12-19 with a test error. A lint rule or error wrapper can enforce this later.

## Data protection

Collected customer data is limited to what appears on the receipt: name, phone, email, purchase details. Retention and deletion policy, plus vendor data export and deletion, are defined in Phase 12. Marketing consent is separate and not collected in V1. Historical uploads are never treated as marketing consent.

## Audit

Admin access to vendor data, template approvals, receipt approvals, status changes and job retries are written to `audit_logs`. Vendor profile edits are already written (see above).

## Reporting a vulnerability

Contact the repository owner privately. Do not open a public issue for security problems.
