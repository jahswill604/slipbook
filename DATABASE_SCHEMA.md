# Database Schema

Migrations live in `supabase/migrations/` and are the only way the schema changes. Tests live in `supabase/tests/` and are run by hand in a development project (not yet in CI).

## Tenant core (Phase 2, task 1)

Migration: `20261219000001_tenant_core.sql`. Tests: `tenant_isolation.sql`.

| Table | Purpose | Key relationships | Indexes |
|---|---|---|---|
| `vendors` | One row per business workspace: `name`, `status` (`pending`, `active`, `suspended`). New vendors start `pending`; activation is manual. | Parent of every vendor-owned table added later. | Primary key `id`. |
| `vendor_members` | Which user belongs to which vendor, role `owner` or `staff`. | `vendor_id` references `vendors` (cascade); `user_id` references `auth.users` (cascade). | Primary key `(vendor_id, user_id)`; `user_id` for "my vendors". |

Access model:

- RLS is enabled and forced on both tables; `anon` has no access.
- `vendors`: members read their vendor; owners update `name` only. `status` is not writable by clients, so a vendor cannot reactivate itself after suspension.
- `vendor_members`: members read teammates. Clients have no insert, update or delete rights; membership changes are server-side (staff invites, Phase 4).
- A vendor is created only through `create_vendor(name)`, which makes the caller the owner in one transaction.
- `is_vendor_member` and `is_vendor_owner` are `SECURITY DEFINER` with an empty `search_path`, so policies avoid recursing into RLS.
- Platform admin access is not granted via RLS. It will use the server-side service role with audit logging in Phase 11.

## Audit log and storage (Phase 2, task 2)

Migration: `20261219000002_storage_and_audit.sql`. Tests: `storage_and_audit.sql`.

| Table | Purpose | Key relationships | Indexes |
|---|---|---|---|
| `audit_logs` | Append-only record of sensitive actions: `actor_type` (`user`, `system`, `platform_admin`), `action`, optional target, `metadata` (never PII or secrets). | `vendor_id` and `actor_user_id` are plain UUIDs with no foreign key, so history survives vendor or user deletion. | `(vendor_id, created_at desc)`, `actor_user_id`. |

- Vendor owners can read their own vendor's log. Staff and `anon` cannot. Clients cannot write.
- Writes happen server-side only. Triggers block UPDATE, DELETE and TRUNCATE for every role, including the service role.
- `create_vendor` writes a `vendor.created` row.

### Storage

Three private buckets (10 MB limit each): `receipt-samples` and `receipt-images` (JPEG, PNG, WebP, HEIC) and `receipt-pdfs` (PDF).

- Path convention: `<vendor_id>/<file>`. `storage_vendor_id(name)` returns the vendor from the first segment, or NULL when it is not a UUID, so malformed paths match no policy.
- Members read their vendor's files in all three buckets.
- Members upload to `receipt-samples` and `receipt-images` in their own vendor folder only, and only while the vendor is not suspended.
- `receipt-pdfs` has no client insert policy: PDFs are written server-side. No client update or delete policies exist on any bucket.
- Downloads are meant to use short-lived signed URLs created server-side (built with the upload UI in Phase 6).

## Verification

Both migrations are applied to the development Supabase project `slipbook` (`jvnakseduzhdtmanxjae`, eu-west-2). On 2026-12-19:

- `tenant_isolation.sql` returned `ALL TENANT ISOLATION TESTS PASSED`.
- `storage_and_audit.sql` returned `ALL STORAGE AND AUDIT TESTS PASSED`.
- Both roll back and left no rows behind.
- `tenant_isolation.sql` was run before task 2 changed `create_vendor` and has not been re-run since. The task 2 test exercises `create_vendor` and the vendor RLS indirectly.

## Known limitations

- The Supabase security advisor warns that `create_vendor`, `is_vendor_member`, `is_vendor_owner` and `can_write_vendor_files` are callable through `/rest/v1/rpc`. `create_vendor` is intended. The helpers only report on the caller's own membership; moving them to a non-exposed schema is a possible later hardening.
- Suspended vendors can still read their files; only uploads are blocked.
- File content is not scanned and MIME type is enforced by bucket settings, so deeper upload validation belongs in Phase 6.
- No limit on how many vendors one user can create. Rate limiting comes with the auth and API work.
- Vendor category, profile and settings belong to Phase 4.
