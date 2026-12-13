# Medicare AI — Doctor Intelligence Implementation Phase Plan

## Execution rules

Read `AGENTS.md`, `README.md`, source files, Supabase migrations, environment examples and the original Doctor Intelligence document before editing. Reuse existing conventions. Never seed fake doctors in production. Do not scrape NMC or undocumented endpoints. Report sandbox vs production access separately.

## Phase 0 — Repository and access audit

1. Map current Doctor Intelligence pages, APIs, database tables, auth roles and UI components.
2. Identify any existing doctors and classify each as real, test fixture, imported or unknown.
3. Inspect NMR public search and current official ABDM HPR/UHI documentation.
4. Confirm whether project is eligible for HPR/UHI sandbox and what current production onboarding/certification requires.
5. Inspect current appointment/email implementation and determine if any live schedules exist.
6. Produce `docs/doctor-intelligence-audit.md`, listing existing code, gaps, access blockers and recommended smallest changes.

**Exit:** no code changes before audit and source-access report.

## Phase 1 — Real provider onboarding and directory (P0)

1. Build doctor application/profile submission using existing auth.
2. Add controlled roles and profile publication states.
3. Store registration evidence privately.
4. Add manual admin verification workflow against official sources.
5. Store verification source, result, reviewer and timestamp.
6. Build public-safe doctor DTO and search.
7. Remove/disable test records from production paths.
8. Build real empty, loading and partial-source states.

**Exit:** only actual approved provider records appear publicly; profile provenance is visible.

## Phase 2 — Medicare-maintained live availability (P0)

1. Implement provider schedule editor, clinic timezone and exception/holiday calendar.
2. Generate or query future slot instances.
3. Build availability API with fetched/update timestamps.
4. Add Supabase Realtime only if enabled and tested in current project; otherwise use short polling.
5. Implement idempotent booking with transaction/row lock/unique constraint.
6. Add doctor accept/decline and patient appointment history.
7. Add in-app notifications.
8. Test overlapping schedules, stale slots and concurrent bookings.

**Exit:** a participating doctor can publish and manage real slots; double-booking tests show only one successful reservation.

## Phase 3 — HPR adapter (P1, access-dependent)

1. Apply through official ABDM sandbox process.
2. Obtain approved sandbox credentials and current API docs.
3. Implement HPR search/profile adapter using documented endpoints only.
4. Persist allowed identity fields and last-check metadata.
5. Test registry unavailable, no-match, multiple-match and credential refresh cases.
6. Apply for production access/certification only after programme requirements are met.

**Exit:** end-to-end sandbox verification proven; production badge only after production credentials are approved and verified.

## Phase 4 — UHI adapter (P1, access/provider-dependent)

1. Select exact current UHI protocol version from official materials.
2. Establish participant role, gateway/network registry and callback requirements.
3. Implement signed/authenticated asynchronous callbacks, correlation IDs, timeout, retries and idempotency.
4. Add provider discovery and availability search.
5. Implement full provider booking lifecycle and reconcile final status from callbacks.
6. Run sandbox end-to-end with a real participating test provider.
7. Enable production only after approval and network provider participation.

**Exit:** sandbox transaction is evidenced; otherwise mark integration blocked, not implemented.

## Phase 5 — Comparison and AI specialty suggestion (P1)

1. Compare only source-backed fields.
2. Add deterministic specialty mapping fallback.
3. Optionally use existing Gemini integration, server-side only.
4. Validate suggested specialty IDs against controlled taxonomy.
5. Route urgent concerns to safety message.
6. Verify AI cannot create doctors, fees, locations or slots.

## Phase 6 — Maps, notifications and hardening

- Reuse the existing map component for approved clinic coordinates; optionally evaluate HFR facility lookup after access approval.
- In-app notification events are primary free channel.
- Email remains optional and best effort via existing SMTP/Nodemailer configuration; do not block booking on email failure.
- Add safe audit logs, abuse/rate limits, security tests and responsive accessibility tests.

## Minimum test matrix

| Scenario | Expected |
|---|---|
| No providers onboarded | Honest empty state; no demo doctor cards |
| HPR credentials missing | HPR unavailable/not configured, no verification claim |
| Manual NMR check | Reviewer, source and date recorded |
| UHI callback duplicated | Idempotent processing |
| UHI provider timeout | Pending/unknown or source unavailable, not fake success |
| Provider edits slot | Patient view refreshes or polls to latest state |
| Two patients book one slot concurrently | Exactly one succeeds |
| Doctor tries to edit another doctor's schedule | Forbidden |
| Patient tries to read another appointment | Forbidden |
| Email delivery fails | Booking remains persisted and visible |

## Definition of done

Every phase has working UI, API validation, ownership checks, database constraints, tests and documentation. Final report must classify integrations as **production-live**, **sandbox-only**, **manual verification**, **Medicare-provider-managed**, **blocked by access**, or **not implemented**. Never claim nationwide real-time availability without measured coverage evidence.
