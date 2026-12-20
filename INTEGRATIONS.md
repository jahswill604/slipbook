# Integrations

Nothing is activated or purchased without owner approval.

| Service | Purpose | Needed from | Cost note |
|---|---|---|---|
| GitHub | Source control and CI | Now | Free for public repo |
| Supabase | Postgres, Storage, Queues | Phase 1-2 (dev project) | Free tier for development; paid plan likely before production for backups |
| Clerk | Sign-in, sign-up, sessions, MFA | Phase 3 (dev app "Slipbook") | Free tier for development; check monthly active user pricing before production |
| Vercel | Hosting | Phase 1 | Hobby is not for commercial use; Pro is needed for production. Needs approval |
| Resend | Transactional email | Phase 3 | Free tier available |
| Groq API (default model `qwen/qwen3.8-27b`) | Template analysis and extraction | Phase 5 | Pay per use (about $0.80 per million input and $4 per million output tokens at last check). Set a spend limit in the Groq console. Needs owner approval before production |
| Sentry | Error monitoring | By Phase 12 | Free tier available |
| PostHog | Product analytics | Only if needed | Deferred |

## Deferred (interfaces only, not built in V1)

WhatsApp Business Platform, Paystack or Flutterwave, AI image and video analysis, AI video generation.

## Adapter interfaces

AI, email, storage and PDF are accessed through interfaces in `src/integrations` so a provider can be replaced without touching business logic.

### AI adapter (`src/integrations/ai`)
- `types.ts`: `AiProvider` interface, typed `AiResult` and error codes. Output is untrusted: the caller passes a `validate` function and anything that fails becomes `schema_mismatch` ("needs review"), never guessed data.
- `groq.ts`: Groq implementation. Server-side only. JPEG, PNG and WebP, up to 14 MB. Non-strict JSON Schema mode, reasoning off, 60 s timeout. Error messages never include the key or model output.
- `index.ts`: `createAiProvider()` returns `not_configured` when `GROQ_API_KEY` is missing.
- Env: `GROQ_API_KEY` (server-only secret), `GROQ_MODEL` (optional). The model is configuration, so it can change without code changes.
- Known limits: HEIC uploads must be converted to JPEG before analysis; Groq accepts at most 3 images per request; handwriting accuracy is unverified until Phase 5 task 2.
