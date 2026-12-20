# API Documentation

Status: reflects what exists today (Phases 0 to 4). There is no public REST API yet. The app talks to its own server actions and to Supabase under Row Level Security.

## HTTP routes

| Method and path | Auth | Purpose |
|---|---|---|
| `GET /api/health` | None | Liveness probe. Returns `{"status":"ok"}`, never cached, reveals nothing about the environment |

## Server actions

Server actions are not a public API. Each one calls `requireUserId()` first, takes the vendor from the caller's own membership, and validates input on the server.

| Action | File | Who may call | What it does |
|---|---|---|---|
| `createBusinessAction` | `src/app/onboarding/actions.ts` | Any signed-in user without a business | Validates the profile and calls `create_vendor`. One business per account in V1 (enforced in the action only, see `SECURITY.md`) |
| `updateBusinessProfileAction` | `src/app/settings/actions.ts` | Business owner | Validates and calls `update_vendor_profile`. Ignores any vendor id in the form |

## Database functions (callable through Supabase RPC)

Both are `SECURITY DEFINER` with an empty `search_path`, executable by `authenticated` only (not `anon`).

### `create_vendor(p_name, p_category_code, p_phone, p_address) returns uuid`

Creates a vendor with status `pending`, makes the caller its owner and writes a `vendor.created` audit entry.

| SQLSTATE | Meaning |
|---|---|
| `28000` | Not authenticated (no verified token subject) |
| `22023` | Invalid name, unknown category, phone not in E.164 form, or invalid address |

### `update_vendor_profile(p_vendor_id, p_name, p_category_code, p_phone, p_address) returns void`

Owner-only edit. Trims input, validates, updates, and writes a `vendor.profile_updated` audit entry listing changed field names only. A save with no change writes nothing. Checks run in this order:

| Order | SQLSTATE | Meaning |
|---|---|---|
| 1 | `28000` | Not authenticated |
| 2 | `42501` | Caller is not the owner of that vendor (also returned for unknown vendors) |
| 3 | `22023` | Invalid input |
| 4 | `55000` | Vendor is suspended |

## Direct table access

Signed-in users can `SELECT` (filtered by Row Level Security) from `vendors`, `vendor_members`, `vendor_categories` and `audit_logs` (owners only, their own vendor). They have no `INSERT`, `UPDATE` or `DELETE` on any public table. `anon` has no access.

## Storage

Private buckets `receipt-samples`, `receipt-images` and `receipt-pdfs` (10 MB limit). Object paths start with the vendor id. Members read their vendor's files. Members of a non-suspended vendor may upload to `receipt-samples` and `receipt-images`. `receipt-pdfs` has no client write access. No upload UI exists yet.

## Planned

Receipt, template, customer and admin endpoints are documented here as each phase adds them.
