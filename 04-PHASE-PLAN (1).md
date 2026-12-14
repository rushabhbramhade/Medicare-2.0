# Medicare AI — Medicine Intelligence Implementation Phase Plan

## Execution rules

Read current `AGENTS.md`, `README.md`, source code, migrations, environment examples and the original Medicine Intelligence document before editing. Preserve the app. Do not scrape NPPA/e-pharmacy portals, invent Indian medicine records, expose API keys or use fixtures as live results. Verify current public API docs and quotas before implementation.

## Phase 0 — Repository and source audit

1. Map existing medicine routes, components, API modules and tables.
2. Inspect Supabase migrations, RLS and metadata-mode fallback.
3. Inspect FastAPI OCR/extraction support and private storage behavior.
4. Verify network connectivity to RxNav, openFDA and DailyMed from the backend.
5. Confirm their live request shapes, query fields, terms and quota behavior.
6. Verify NPPA portal and whether any documented API/approved data feed exists; if not, use direct portal link.
7. Identify existing demo/seed records and ensure production cannot load them.
8. Create `docs/medicine-intelligence-audit.md`.

**Exit:** source and code gaps are documented; no code change before audit.

## Phase 1 — Live reference source adapters (P0)

1. Create provider interface and typed source-health response.
2. Implement documented RxNav/RxNorm search and detail calls.
3. Implement openFDA drug-label search and detail calls.
4. Implement DailyMed REST v2 search/label detail calls.
5. Add strict timeouts, bounded parallelism, rate limits, caching and circuit breakers.
6. Preserve source IDs, region, source URL, retrievedAt and sourceUpdatedAt.
7. Add partial results and no-match vs outage distinction.
8. Build contract tests using fixtures only in tests; never return fixtures as production results.
9. Add admin/source health diagnostics.

**Exit:** live backend API calls return source records; provider failures are accurately represented.

## Phase 2 — India coverage transparency and search UX (P0)

1. Add India-default region and clear region metadata.
2. Add versioned local imports only for permitted CDSCO/NLEM documents, with source document, publication date, checksum and import date.
3. Add official NPPA Pharma Sahi Daam outbound link.
4. Do not scrape the NPPA portal or claim a public API exists without documentation.
5. Build source health, partial response, no-result and outage states.
6. Ensure US-source labels never appear as Indian approval or India availability.

**Exit:** user understands that connected free reference APIs are not a complete Indian medicine catalogue.

## Phase 3 — Details and comparison (P0)

1. Build source-aware medicine detail screen.
2. Render only available source-backed label sections.
3. Add region/source/version/retrieval metadata.
4. Implement comparison of two exact source records.
5. Prevent fuzzy deduplication across different ingredients/strengths/forms.
6. Add substitution caution.

**Exit:** every clinical fact traces to a source; uncertain fields remain unknown.

## Phase 4 — Prescription OCR and human confirmation (P1)

1. Reuse private Supabase Storage and existing Vault security patterns.
2. Add secure PDF/JPEG/PNG upload.
3. Extract embedded PDF text first.
4. Use local Tesseract OCR for scanned files.
5. Add page/image resource limits and cleanup.
6. Parse candidate medicine fields as unconfirmed.
7. Build original document vs extracted candidate review screen.
8. Require explicit confirmation per field.
9. Ensure no unconfirmed candidate creates medication or reminder.

**Exit:** private upload and OCR work; ambiguous instructions remain unconfirmed.

## Phase 5 — My Medicines and reminders (P1)

1. Add owner-scoped medication records and RLS.
2. Distinguish catalogue-linked, prescription-confirmed and user-entered records.
3. Add add/edit/pause/complete/archive/delete flows.
4. Add user-managed reminder schedule and timezone.
5. Implement in-app reminders as free baseline.
6. Add browser notifications only with permission, service worker and real end-to-end delivery test.
7. Report scheduled vs delivered distinctly.

**Exit:** private records; exact user-entered schedule; disable/delete works.

## Phase 6 — Pharmacy discovery (P2, provider-dependent)

1. Search for a documented pharmacy inventory feed or partner API.
2. If none, support location-only POI discovery through permitted sources and policy-compliant usage.
3. Never infer stock, price or open-now from map place result.
4. Show source and last-updated time.

**Exit:** location listings are honest; inventory UI is disabled until a merchant data feed exists.

## Phase 7 — Safety, security and release QA

- Keep interactions disabled until validated data and clinical governance are approved.
- Test source 429/5xx/timeouts, partial response, cache freshness and regional labelling.
- Test cross-user prescription access, RLS and storage privacy.
- Scan frontend bundle and Git diff for secrets.
- Test OCR uncertainty and deletion/retention.
- Run lint, typecheck, unit, integration, build and health checks.
- Update README, `.env.example`, API/source docs and troubleshooting.

## Test matrix

| Scenario | Expected result |
|---|---|
| RxNorm match | Source-backed terminology with US scope |
| RxNorm no match | No match in RxNorm only |
| openFDA 429 | Quota state; no retry storm |
| DailyMed current SPL | Label with current version/update metadata |
| NPPA price action | Official portal opens; no invented value |
| All providers down | Provider-outage state, not no medicine exists |
| Two strengths | Distinct records |
| US source on India search | Prominent US-region warning |
| Unclear prescription dose | Needs review; no inference |
| User A accesses User B prescription | Denied |
| No pharmacy feed | Location only; no stock indicator |
| Browser notification permission denied | In-app fallback, accurate delivery state |

## Definition of done

Only call a feature complete if a real provider or real user-created record powers it, the source and region are displayed, quota/terms are respected, security tests pass and known limits are documented. Fixtures remain test-only.
