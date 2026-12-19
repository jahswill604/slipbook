# Development Roadmap

Rule for every item: BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL.

## Phases

| Phase | Scope | Status |
|---|---|---|
| 0 | Repo and design audit, architecture docs, roadmap | In review |
| 1 | Foundation: Next.js scaffold, config, design tokens, shared components, routing, error handling, logging, CI | Not started |
| 2 | Database: schema, migrations, tenant model, roles, RLS, storage policies, security tests | Not started |
| 3 | Auth: register, login, logout, password reset, sessions, protected routes | Not started |
| 4 | Vendor management: registration, categories, profile, membership, settings | Not started |
| 5 | Template recreation: sample upload, AI analysis, definition, preview, editing, approval, versioning | Not started |
| 6 | Receipt ingestion: upload UI, private storage, validation, jobs, status | Not started |
| 7 | AI extraction: adapter, structured output, validation, uncertainty, duplicates | Not started |
| 8 | Review and approval UI | Not started |
| 9 | PDF generation, preview, download, version preservation | Not started |
| 10 | Receipt and customer libraries | Not started |
| 11 | Administration: dashboard, vendors, usage, jobs, audit | Not started |
| 12 | Production readiness: security review, isolation tests, performance, backup and recovery, accessibility, deployment | Not started |

## First tasks

- Phase 1, task 1: Next.js and TypeScript scaffold with lint, type check, test runner and a GitHub Actions CI workflow.

## Decisions log

| Date | Decision | Reason |
|---|---|---|
| 2026-12-19 | Repo name `slipbook` | Brand in the design (Receiptly) collides with existing apps; name and logo are config-driven so they can change |
| 2026-12-19 | Email and password login only in V1 | Phone login needs a paid SMS provider; design shows email-or-phone, so the phone option is deferred |
| 2026-12-19 | No Export or Add Customer buttons in V1 | Not in the V1 feature list in the product brief |
| 2026-12-19 | PDF via @react-pdf/renderer | Works on serverless without a headless browser |

## Screens in the design versus gaps

Covered by the design: welcome, login, register, forgot password, business info, category, sample upload, template analysis, template approval, vendor dashboard, upload, AI processing, review, approved template, PDF receipt, receipt library, receipt detail, customer directory, customer profile, vendor settings, admin dashboard, responsive views.

Missing and to be designed in the matching phase: email verification, set new password, template editor, upload failure and retry state, duplicate warning, archive, filter panel, template version history, staff invite, admin vendor detail, failed-job detail, audit log, data export and deletion, empty states.

## Out of scope for V1 (do not build)

V2: live digital receipt creation, customer QR confirmation, consent capture, signatures, WhatsApp delivery, product image extraction.
V3: AI advert video, media library, campaigns, recommendations, attribution analytics.
