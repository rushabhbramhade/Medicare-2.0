# OpenHands Implementation Prompt — Medicare AI Real-Data Doctor & Medicine Intelligence

You are implementing two enhancements in the existing Medicare AI 2.0 repository. Treat the specification documents in this folder as required product, architecture, design and delivery instructions.

Repository: https://github.com/rushabhbramhade/Medicare-2.0.git

## Required reading

Read before editing:
- `README.md`
- `doctor-intelligence/01-PRD.md`
- `doctor-intelligence/02-ARCHITECTURE.md`
- `doctor-intelligence/03-DESIGN.md`
- `doctor-intelligence/04-PHASE-PLAN.md`
- `medicine-intelligence/01-PRD.md`
- `medicine-intelligence/02-ARCHITECTURE.md`
- `medicine-intelligence/03-DESIGN.md`
- `medicine-intelligence/04-PHASE-PLAN.md`
- Repository `AGENTS.md`, `README.md`, all relevant source code, environment examples and Supabase migrations.

## Non-negotiable rules

1. Extend the existing application; do not rebuild it.
2. Preserve current login, dashboard, Hospital Intelligence, Medical Vault, iCare AI, Profile and design system.
3. Start with Phase 0 audit for both modules. Report current files, routes, schema, existing behavior and gaps before broad edits.
4. Do not fabricate doctors, clinics, medicines, ratings, prices, stock, hours, credentials or appointment slots.
5. Never load test fixtures as production data.
6. Never scrape NMC NMR, NPPA or other portals, reverse-engineer private endpoints, or call undocumented APIs.
7. Treat ABDM HPR/UHI as access-dependent integrations. Sandbox availability is not production access; UHI repository/specification status must be checked at implementation time.
8. Use Medicare provider onboarding and clinic-managed availability as the Doctor Intelligence MVP real-data path. Integrate UHI/HPR/HFR only with issued credentials and approved access.
9. Treat RxNorm, openFDA and DailyMed as international/US reference sources where applicable. Do not claim they are a complete Indian marketed medicine catalogue or proof of Indian approval.
10. For Indian prices, provide an official NPPA Pharma Sahi Daam link unless a documented, permitted API/feed is verified. Do not scrape the interactive portal.
11. Pharmacy place data does not prove stock, price or opening hours. Live inventory requires a participating merchant feed.
12. API keys, Supabase service-role key, SMTP credentials and internal service tokens stay server-side. Never commit `.env` files or print secret values.
13. Use real timestamps and source IDs. Distinguish `live`, `cached`, `stale`, `manual`, `sandbox`, `unavailable` and `not_configured` states.
14. Free tiers have quotas and operational limits. Do not silently use paid services or promise unlimited free usage.
15. Add tests for provider errors, authorization, stale data, duplicate requests, concurrency and all critical safety rules.

## Implementation order

### A. Doctor Intelligence
1. Audit current code and source-access eligibility.
2. Implement doctor/provider onboarding, admin verification and no-demo production search.
3. Implement doctor-managed clinic schedules and timezone-aware slot generation.
4. Add transactional/idempotent appointment booking and doctor accept/decline.
5. Add in-app notifications; email is optional best-effort only.
6. Add clinic map markers from sourced coordinates.
7. Add manual NMR verification workflow.
8. Implement HPR/HFR adapters only after official sandbox credentials/access are confirmed.
9. Implement UHI only after confirming exact protocol version, callbacks, participant requirements and access. Do not pretend a sandbox integration is production-live.
10. Add factual comparison and safe specialty suggestions.

### B. Medicine Intelligence
1. Audit current medicine routes, schema, storage and OCR.
2. Implement server-side source adapters for RxNorm/RxNav, openFDA drug labels and DailyMed REST v2.
3. Enforce provider timeouts, rate limits, caching, source/region metadata and partial failure behavior.
4. Add India coverage notes and the official NPPA price-check link. Add versioned CDSCO/NLEM imports only after confirming document source and reuse terms.
5. Build source-aware details and exact product comparison.
6. Implement private prescription upload, PDF text extraction and local Tesseract OCR.
7. Keep OCR candidates unconfirmed until user reviews each field.
8. Implement private My Medicines and user-entered reminders; never generate dose/schedule.
9. Pharmacy discovery may show location only unless a participating merchant feed confirms stock/status.
10. Keep clinical interaction checking disabled until validated data and clinical governance exist.

## API and UI quality rules

- Reuse current route prefixes, auth guards, DTOs, component library, styling tokens and map package.
- Use source adapters; do not couple UI directly to a single data provider.
- Return provider-level status and timestamps; do not collapse a provider outage into “no result.”
- Preserve exact product strength/form and avoid fuzzy medicine merging.
- Keep doctor verification evidence private and auditable.
- Prevent appointment double-booking with database-level constraints/transactions, not frontend button state.
- Confirm UHI booking only after the provider/network confirms it.
- RLS plus backend ownership checks are both required for private patient/doctor data.

## Final report required

For each feature, report:
- Fully implemented and tested.
- Partially implemented.
- Sandbox-only.
- Manual workflow.
- Blocked by access/credentials.
- Not implemented.

Also list changed files, migrations/RLS, API routes, environment variable names (never values), sources and terms checked, commands/tests run, build/health results, free-tier/usage limitations and remaining work.

Do not claim success for a mock UI or a stubbed API. Begin with the Phase 0 audit and do not skip it.
