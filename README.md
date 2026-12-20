# slipbook

Multi-vendor AI invoice digitisation SaaS. Turns handwritten and printed invoices (the carbon-copy invoice books many Nigerian shops use) into searchable digital records with vendor-specific templates and PDFs.

**Status:** Phases 0 to 4 done; Phase 5 (template recreation) in progress. See HANDOFF.md for the current state.

## Product in one paragraph

Businesses register independently, upload a sample of their existing invoice, and approve an AI-recreated digital template. They then upload old handwritten or printed invoices; AI extracts the data, the vendor reviews and approves it, and the system produces a branded PDF and a searchable record. Vendors do not have to change how they sell.

The first pilot targets gadget shops in Port Harcourt, Nigeria, but nothing is hardcoded to that category. What vendors call their documents on screen comes from one config value (`DOCUMENT_LABEL` in `src/config/brand.ts`); internal database names such as `receipt_template_samples` are not renamed.

## Getting started

Requires Node 22.

```bash
npm install
cp .env.example .env.local
npm run dev
```

Checks:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) - system design, modules, tenancy, pipelines
- [DEVELOPMENT_ROADMAP.md](DEVELOPMENT_ROADMAP.md) - phases, scope, decisions log
- [SECURITY.md](SECURITY.md) - threat model and controls
- [INTEGRATIONS.md](INTEGRATIONS.md) - third-party services and cost notes
- [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) - tokens, components, screens from the UI design
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [API_DOCUMENTATION.md](API_DOCUMENTATION.md), [DEPLOYMENT.md](DEPLOYMENT.md), [TESTING.md](TESTING.md)
- [HANDOFF.md](HANDOFF.md) - current state for anyone continuing the work
- [CHANGELOG.md](CHANGELOG.md)

## Workflow

BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL. One small feature at a time.
