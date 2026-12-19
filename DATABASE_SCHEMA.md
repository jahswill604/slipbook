# Database Schema

Migrations live in `supabase/migrations/` and are the only way the schema changes.

## Tenant core (Phase 2, task 1)

Migration: `20261219000001_tenant_core.sql`. Tests: `supabase/tests/tenant_isolation.sql`.

### Tables

| Table | Purpose | Key relationships | Indexes |
|---|---|---|---|
| `vendors` | One row per business workspace. Holds `name` and `status` (`pending`, `active`, `suspended`). New vendors start `pending`; activation is manual. | Parent of every vendor-owned table added later. | Primary key `id`. |
| `vendor_members` | Which user belongs to which vendor, with role `owner` or `staff`. | `vendor_id` references `vendors` (cascade), `user_id` references `auth.users` (cascade). | Primary key `(vendor_id, user_id)`; `user_id` index for "my vendors". |

### Access model

- RLS is enabled and forced on both tables.
- `vendors`: members can read their vendor; owners can update `name` only. `status` is not writable by clients, so a vendor cannot reactivate itself after suspension.
- `vendor_members`: members can read teammates in the same vendor. Clients have no insert, update or delete rights. Membership changes will be server-side (staff invites, Phase 4).
- `anon` has no access to either table.
- A vendor is created only through `create_vendor(name)`, which makes the caller the owner in one transaction.
- `is_vendor_member` and `is_vendor_owner` are `SECURITY DEFINER` with an empty `search_path`, so policies can check membership without recursing into RLS.
- Platform admin access is not granted via RLS. It will go through the server-side service role with audit logging in Phase 11.

### Verification

Applied to the development Supabase project `slipbook` (`jvnakseduzhdtmanxjae`, eu-west-2) on 2026-12-19. `tenant_isolation.sql` returned `ALL TENANT ISOLATION TESTS PASSED` and left no rows behind. It covers cross-tenant read and write, owner vs staff, blocked direct inserts and role changes, blank names, and anon access.

### Known limitations

- The Supabase security advisor warns that `create_vendor`, `is_vendor_member` and `is_vendor_owner` are callable via `/rest/v1/rpc`. `create_vendor` is intended. The two helpers only report on the caller's own membership; moving them to a non-exposed schema is a possible later hardening.
- No limit yet on how many vendors one user can create. Rate limiting is planned with the auth and API work.
- Vendor category, profile and settings belong to Phase 4.
