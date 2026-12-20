# Deployment

Status: reflects what exists today (Phases 0 to 4). Items marked **Not verified** have not been exercised end to end. Update this file whenever deployment changes.

## Environments

| Environment | App | Database | Auth |
|---|---|---|---|
| Development | `npm run dev` locally | A dedicated Supabase dev project | Clerk development instance |
| Preview | Vercel preview deployment per pull request | Same dev project (no separate staging database yet) | Clerk development instance |
| Production | Not created yet | Not created yet | Not created yet |

A separate staging database and a production Supabase project and Clerk production instance are required before any real vendor uses the product (Phase 12). Creating them can incur cost and needs the owner's approval.

## Environment variables

Source of truth: `.env.example`. Real values live in Vercel and `.env.local`, never in git.

| Variable | Where it is safe | Notes |
|---|---|---|
| `NEXT_PUBLIC_BRAND_NAME`, `NEXT_PUBLIC_BRAND_TAGLINE` | Browser | Brand configuration |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Browser | Publishable key only. The app rejects secret and service-role keys here |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Browser | Clerk publishable key |
| `CLERK_SECRET_KEY` | **Server only** | Never prefix with `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL`, `NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL` | Browser | Routes |
| `APP_ENV` | Server | `development`, `preview` or `production` |
| `LOG_LEVEL` | Server | `debug`, `info`, `warn`, `error` |

There is no Supabase service-role key in the app today. When workers arrive (Phase 6 and later) it will exist in server and worker environments only.

## Continuous integration

- `.github/workflows/ci.yml` runs on every pull request and on pushes to `main`: install, lint, typecheck, unit tests (`npm test`), production build (with placeholder Clerk keys).
- `.github/workflows/db-tests.yml` runs when `supabase/**` changes: starts a throwaway local Supabase stack, applies every migration from scratch and runs every file in `supabase/tests`. It never touches a hosted project.

## Database migrations

1. Add a new file in `supabase/migrations/` named `YYYYMMDDNNNNNN_description.sql`. Never edit a migration that has been applied; add a new one.
2. Add or update a SQL test in `supabase/tests/`. Each test file runs in one transaction, rolls back and ends with a row containing `PASSED`.
3. Apply to the **development** project first and run the tests there.
4. Open a pull request. `db-tests` must pass.
5. Destructive migrations (dropping data, columns or tables) need the owner's explicit approval.

Hosted projects record migrations with their own version timestamps, so version numbers in the hosted history can differ from file names. The function and table definitions are what must match.

## One-time dashboard setup (not in code)

- Supabase, Authentication, Third-Party Auth: add Clerk using the Clerk instance domain.
- Clerk: the session token must include `role: authenticated`.
- Vercel: set the environment variables above.
- Supabase, Authentication: turn off new email sign-ups once Clerk is live.

**Not verified:** sign-in through the Clerk token reaching Row Level Security (sign up, onboarding, dashboard, settings) has not been run against live Clerk and the hosted Supabase project. See `DEVELOPMENT_ROADMAP.md`.

## Health check

`GET /api/health` returns `{"status":"ok"}` with `Cache-Control: no-store`. It reports nothing about the environment. It is a liveness probe only; a readiness check (database, queue) is planned.

## Recommended repository settings

On 2026-12-20 a pull request was merged 14 seconds after opening, before CI finished, and a failing test reached `main`. To prevent this:

- Protect `main`: require pull requests and require the `checks` status (and `db-tests` when `supabase/**` changes) before merging.
- Enable secret scanning and push protection.
- Enable Dependabot security updates.

These are GitHub settings, not code, and are the owner's to switch on.

## Not done yet

Production environment, backups and recovery procedure, error monitoring, security headers, uptime monitoring, and rollback procedure. All are Phase 12 items.
