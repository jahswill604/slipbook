# Design System

Source: the supplied UI design board. Hex values below were read from the image and must be verified when tokens are implemented in Phase 1.

## Brand

Clean, modern, trustworthy SaaS. Mobile-first. Professional and business-friendly. Brand name and logo are configuration values (the design lists the logo as replaceable).

## Document naming

The design board says "receipt" throughout (Receipt Library, Receipt Detail, PDF Receipt). The documents the pilot vendors actually use are carbon-copy invoice books, so on-screen wording says "invoice" (decided 2026-12-20). The word comes from `DOCUMENT_LABEL` in `src/config/brand.ts`; screens must build their copy from it rather than typing "receipt" or "invoice". Layouts and components from the board are unchanged.

## Colour tokens

| Token | Value | Use |
|---|---|---|
| brand-primary | #0B1F4B | Deep navy, headers, dark logo |
| brand-secondary | #2563EB | Primary actions, links |
| brand-accent | #10B981 | Success accents, verification mark |
| bg | #F8FAFC | App background |
| surface | #FFFFFF | Cards |
| text-primary | #0F172A | Body text |
| text-secondary | #64748B | Secondary text |
| border | #E2E8F0 | Dividers, inputs |
| success | #16A34A | Approved |
| warning | #F59E0B | Awaiting review |
| error | #DC2626 | Failed |
| info | #2563EB | Processing |

Colour is never the only status signal: badges also carry text.

## Typography

Inter. Display 32 bold, page heading 24 bold, section heading 20 semibold, card heading 18 semibold, body 16 regular, secondary 14 regular, labels 14 medium, buttons 16 semibold, tables 14 regular, numeric money 20 bold.

## Breakpoints

375, 390, 430, 768, 1280 and above.

## Components to build

Buttons (primary, secondary, icon), inputs (text, search, dropdown, date), checkboxes, cards, upload zone, tabs, status badges, filter chips, pagination, modal and confirm dialog, toasts, tables, navigation (mobile bottom or drawer, desktop sidebar), invoice preview, empty, loading and error states.

## Screen inventory

Auth: welcome, login, register, forgot password.
Onboarding: business info, category, sample upload, template analysis, template approval.
Vendor: dashboard, upload, AI processing, review, invoice library, invoice detail, customer directory, customer profile, settings.
Admin: dashboard, vendors, processing jobs, usage.

## Notes

The design includes sample figures (for example 1,248 businesses, N289,000). These are illustrative only; all production screens use real data.
