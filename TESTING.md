# Testing

## Application checks (CI job `checks`)

`npm run lint`, `npm run typecheck`, `npm test` (Vitest) and `npm run build` run on every push to `main` and every pull request.

## Database security tests (CI job `db-tests`)

The SQL files in `supabase/tests` check tenant isolation, storage policies and the audit log.

- Each file runs in one transaction and rolls back at the end.
- A failure raises an exception that starts with `FAIL`.
- A passing file prints a result row containing `PASSED`.
- The `DB tests` workflow starts a throwaway local Supabase stack, applies every migration from scratch, runs each file with `psql -v ON_ERROR_STOP=1`, and fails if any file errors or prints no `PASSED` row.
- It runs when anything under `supabase/` or the workflow itself changes.
- It never connects to a hosted Supabase project and needs no secrets.

Every new table that holds vendor data must ship with a migration, RLS policies and a matching isolation test in `supabase/tests`. Each new test file must end with a result row containing `PASSED`.

### Run the database tests locally

Requires Docker and the Supabase CLI.

```
supabase start
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -v ON_ERROR_STOP=1 -f supabase/tests/tenant_isolation.sql
supabase stop
```

### Known limitations

- The workflow file is staged in `github-folder/workflows/` because the GitHub connection used here cannot write to `.github/workflows`. Move it to `.github/workflows/db-tests.yml` to activate it.
- The workflow uses the latest Supabase CLI. Pin a specific version once the first run is green.
- Application tests do not yet exercise a real database.
