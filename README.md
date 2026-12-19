# slipbook

Multi-vendor AI receipt digitisation SaaS. Turns handwritten and printed receipts into searchable digital records with vendor-specific templates and PDFs.

**Status:** Phase 1 in progress (project foundation). The app is a minimal scaffold; no product features yet.

## Product in one paragraph

Businesses register independently, upload a sample of their existing receipt, and approve an AI-recreated digital template. They then upload old handwritten or printed receipts; AI extracts the data, the vendor reviews and approves it, and the system produces a branded PDF and a searchable record. Vendors do not have to change how they sell.

The first pilot targets gadget shops in Port Harcourt, Nigeria, but nothing is hardcoded to that category.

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
- [CHANGELOG.md](CHANGELOG.md)

Planned for later phases: DATABASE_SCHEMA.md, API_DOCUMENTATION.md, DEPLOYMENT.md, TESTING.md.

## Workflow

BUILD, TEST, REVIEW, HANDOFF, COMMIT, PUSH, WAIT FOR APPROVAL. One small feature at a time.
