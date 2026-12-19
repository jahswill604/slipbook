# Changelog

## Unreleased

- Phase 3 (task 2): added the session-refresh proxy (`src/proxy.ts`, `src/lib/supabase/session.ts`). It verifies the Supabase session on each page request, copies refreshed cookies to the request and response, and marks such responses `private, no-store`. It does not authorize or redirect, and it fails open (logging the error type only) so a Supabase outage cannot take the site down. The health check and static assets are skipped. No new dependencies.
- Phase 2 (task 4): added `supabase/config.toml`, the `DB tests` GitHub Actions workflow (`.github/workflows/db-tests.yml`) that starts a throwaway local Supabase stack, applies all migrations and runs the SQL security tests, and `TESTING.md`. First run on main was green. No app code, dependencies or migrations changed.
- Phase 3 (task 1): added `@supabase/supabase-js` and `@supabase/ssr`, plus a browser client (`createSupabaseBrowserClient`) and a per-request server client (`createSupabaseServerClient`) with cookie-based sessions. Both use only the publishable key, so RLS applies. Generated database types and the auth screens come in later tasks.
- Phase 2 (task 3): validated public Supabase config (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) in `src/lib/supabase/public-env.ts`, which rejects secret and service-role keys and never echoes values. No new dependencies; the Supabase client itself arrives with auth in Phase 3.
- Phase 2 (task 2): append-only `audit_logs` (owner-readable, server-write only), three private storage buckets with vendor-scoped policies, and `create_vendor` now logs `vendor.created`. Applied to the dev Supabase project; storage and audit tests pass.
- Phase 2 (task 1): `vendors` and `vendor_members` with forced RLS, definer helpers, `create_vendor()`, least-privilege grants, and a SQL tenant-isolation test script. Applied to the dev Supabase project; isolation tests pass.
- Phase 1 (task 3): typed server env validation (`APP_ENV`, `LOG_LEVEL`), JSON logger that redacts sensitive keys, route and global error screens, 404 screen, server error logging via `instrumentation.ts` (no messages, queries or headers), `/api/health` liveness route, route table. CI is green on main.
- Phase 1 (task 2): design tokens (Tailwind theme) and shared Button, Input, Card and Badge components with tests. Added darker `*-text` colour tokens and `primary-hover` so small text meets WCAG AA contrast; these are not in the design board.
- Phase 1 (task 1): Next.js, TypeScript and Tailwind scaffold, Vitest, brand config, Inter font. CI workflow pending (see handoff).
- Phase 0: architecture, roadmap, security, integrations and design-system documents.
