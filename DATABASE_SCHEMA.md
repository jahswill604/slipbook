# Database Schema

Migrations live in `supabase/migrations/` and are the only way the schema changes. Tests live in `supabase/tests/*.sql` and run in CI (`DB tests` workflow) against a throwaway local Supabase stack; see `TESTING.md`.

## Identity model (Phase 3, task 4a)

Users sign in with Clerk. Clerk user ids are text such as `user_2abc...`, not UUIDs, and Clerk users are not rows in `auth.users`. Supabase accepts Clerk session tokens as a third-party auth provider, and the token carries `role: authenticated`.

- `public.current_user_id()` returns the verified token's `sub` claim as text, or NULL when there is none. It is executable by `authenticated` only.
- Every policy and helper identifies the caller through it. `auth.uid()` is not used, because it casts to uuid and raises an error for a Clerk id.
- A token with the `authenticated` role but no `sub` sees nothing and cannot create a vendor (tested).
- User columns (`vendor_members.user_id`, `audit_logs.actor_user_id`) are text with no foreign key. There is no mirror of Clerk users in this database; the Clerk id is the only link.
- Tenancy (vendors, staff, roles) stays in our own tables. Clerk Organizations are deliberately not used, so there is one source of truth for isolation.

## Tenant core (Phase 2, task 1)

Migration: `20261219000001_tenant_core.sql`, changed by `20261220000001_clerk_user_ids.sql`. Tests: `tenant_isolation.sql`.

| Table | Purpose | Key relationships | Indexes |
|---|---|---|---|
| `vendors` | One row per business workspace: `name`, `status` (`pending`, `active`, `suspended`). New vendors start `pending`; activation is manual. | Parent of every vendor-owned table added later. | Primary key `id`. |
| `vendor_members` | Which user belongs to which vendor, role `owner` or `staff`. | `vendor_id` references `vendors` (cascade); `user_id` is the Clerk user id (text, 1 to 255 characters, no foreign key). | Primary key `(vendor_id, user_id)`; `user_id` for "my vendors". |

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
| `audit_logs` | Append-only record of sensitive actions: `actor_type` (`user`, `system`, `platform_admin`), `action`, optional target, `metadata` (never PII or secrets). | `vendor_id` is a plain UUID and `actor_user_id` is the Clerk user id (text); neither has a foreign key, so history survives vendor or user deletion. | `(vendor_id, created_at desc)`, `actor_user_id`. |

- Vendor owners can read their own vendor's log. Staff and `anon` cannot. Clients cannot write.
- Writes happen server-side only. Triggers block UPDATE, DELETE and TRUNCATE for every role, including the service role.
- `create_vendor` writes a `vendor.created` row.

### Storage

Three private buckets (10 MB limit each): `receipt-samples` and `receipt-images` (JPEG, PNG, WebP, HEIC) and `receipt-pdfs` (PDF).

- Path convention: `<vendor_id>/<file>`. `storage_vendor_id(name)` returns the vendor from the first segment, or NULL when it is not a UUID, so malformed paths match no policy.
- Members read their vendor's files in all three buckets.
- Members upload to `receipt-samples` and `receipt-images` in their own vendor folder only, and only while the vendor is not suspended (`can_write_vendor_files`).
- `receipt-pdfs` has no client insert policy: PDFs are written server-side. No client update or delete policies exist on any bucket.
- Downloads are meant to use short-lived signed URLs created server-side (built with the upload UI in Phase 6).

## Vendor category and profile (Phase 4, task 1)

Migration: `20261220000002_vendor_profile.sql`. Tests: `vendor_profile.sql`.

| Table or column | Purpose | Notes |
|---|---|---|
| `vendor_categories` | Reference data: `code` (primary key, e.g. `electronics_gadgets`), `label`, `sort_order`. Seeded with the seven categories in the design plus `other`. | Categories are rows, so adding one is a data change and the platform is not tied to gadget shops. Authenticated users can read; nobody can write from a client. |
| `vendors.category_code` | The vendor's category. | Foreign key to `vendor_categories`, indexed. |
| `vendors.phone` | Business phone in E.164 form (`+` and 8 to 15 digits). | Check constraint. The app normalises spaces and dashes before saving. |
| `vendors.address` | Business address, 1 to 300 characters. | Check constraint. |

- The three new columns are nullable only for vendors created before this migration. `create_vendor(name, category_code, phone, address)` requires all of them. The old one-argument `create_vendor` is dropped.
- Owners can update `name`, `category_code`, `phone` and `address` on their own vendor. `status` is still not writable. Staff cannot edit the profile.
- Profile edits made directly through the API are not written to `audit_logs` yet (clients cannot write the audit log). Auditing profile changes is planned with the settings work.

## Verification

The `DB tests` workflow applies every migration to a fresh local Supabase database and runs both SQL test files on every change under `supabase/`. The tests use Clerk-style text ids and set the JWT claims directly, so they do not depend on Clerk being reachable.

## Known limitations

- The Supabase security advisor warns that `create_vendor`, `is_vendor_member`, `is_vendor_owner`, `can_write_vendor_files` and `current_user_id` are callable through `/rest/v1/rpc`. `create_vendor` is intended. The helpers only report on the caller's own membership; moving them to a non-exposed schema is a possible later hardening.
- Supabase's own email sign-up can still issue tokens that satisfy these policies. Turn off new sign-ups in the Supabase Auth settings once Clerk is the only login, so every account goes through Clerk.
- Suspended vendors can still read their files; only uploads are blocked.
- File content is not scanned and MIME type is enforced by bucket settings, so deeper upload validation belongs in Phase 6.
- No limit on how many vendors one user can create. Rate limiting comes with the API work.
- Vendor category, profile and settings belong to Phase 4.
