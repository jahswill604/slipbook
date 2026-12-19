# Changelog

## Unreleased

- Phase 2 (task 2): append-only `audit_logs` (owner-readable, server-write only), three private storage buckets with vendor-scoped policies, and `create_vendor` now logs `vendor.created`. Applied to the dev Supabase project; storage and audit tests pass.
- Phase 2 (task 1): `vendors` and `vendor_members` with forced RLS, definer helpers, `create_vendor()`, least-privilege grants, and a SQL tenant-isolation test script. Applied to the dev Supabase project; isolation tests pass.
- Phase 1 (task 3): typed server env validation (`APP_ENV`, `LOG_LEVEL`), JSON logger that redacts sensitive keys, route and global error screens, 404 screen, server error logging via `instrumentation.ts` (no messages, queries or headers), `/api/health` liveness route, route table. CI is green on main.
- Phase 1 (task 2): design tokens (Tailwind theme) and shared Button, Input, Card and Badge components with tests. Added darker `*-text` colour tokens and `primary-hover` so small text meets WCAG AA contrast; these are not in the design board.
- Phase 1 (task 1): Next.js, TypeScript and Tailwind scaffold, Vitest, brand config, Inter font. CI workflow pending (see handoff).
- Phase 0: architecture, roadmap, security, integrations and design-system documents.
