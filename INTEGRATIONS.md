# Integrations

Nothing is activated or purchased without owner approval.

| Service | Purpose | Needed from | Cost note |
|---|---|---|---|
| GitHub | Source control and CI | Now | Free for public repo |
| Supabase | Postgres, Storage, Queues | Phase 1-2 (dev project) | Free tier for development; paid plan likely before production for backups |
| Clerk | Sign-in, sign-up, sessions, MFA | Phase 3 (dev app "Slipbook") | Free tier for development; check monthly active user pricing before production |
| Vercel | Hosting | Phase 1 | Hobby is not for commercial use; Pro is needed for production. Needs approval |
| Resend | Transactional email | Phase 3 | Free tier available |
| OpenAI API | Template analysis and extraction | Phase 5 | Pay per use. Set a monthly spend cap |
| Sentry | Error monitoring | By Phase 12 | Free tier available |
| PostHog | Product analytics | Only if needed | Deferred |

## Deferred (interfaces only, not built in V1)

WhatsApp Business Platform, Paystack or Flutterwave, AI image and video analysis, AI video generation.

## Adapter interfaces

AI, email, storage and PDF are accessed through interfaces in `src/integrations` so a provider can be replaced without touching business logic.
