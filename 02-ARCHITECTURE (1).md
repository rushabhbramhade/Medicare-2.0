# Medicare AI — Medicine Intelligence Architecture (Real-Data Edition)

## 1. Decisions

- Preserve the existing Next.js/NestJS/FastAPI/Supabase architecture.
- All public data adapters run server-side through NestJS.
- Medicine facts come from provider responses or traceable official imports, not generated AI knowledge.
- India and US sources remain clearly separated.
- NPPA is an outbound link unless a documented public API/feed is confirmed.
- Pharmacy inventory requires merchant participation.
- Use local Tesseract/PDF extraction for prescription OCR by default; no paid OCR endpoint.
- User records remain private and separate from public medicine catalogue records.

## 2. High-level architecture

```text
Browser / Next.js (existing Medicare shell)
            |
            | same-origin /backend/*
            v
NestJS API Gateway
  |             |                 |
  |             |                 +--> Supabase Auth/PostgreSQL/private Storage
  |             |
  |             +--> Medicine Source Adapter Registry
  |                    |--> RxNav/RxNorm
  |                    |--> openFDA drug label
  |                    |--> DailyMed REST v2
  |                    |--> Approved India reference index (versioned import)
  |                    +--> Pharmacy API (only if merchant partner exists)
  |
  +--> FastAPI document-processing service (if existing architecture uses it)
           |--> PDF text extraction
           |--> Tesseract OCR
           +--> parsed, unconfirmed prescription candidates
```

## 3. Provider interface

```ts
interface MedicineDataProvider {
  id: string;
  region: string;
  search(query: MedicineSearchQuery): Promise<ProviderMedicineResult>;
  getDetails?(sourceRecordId: string): Promise<ProviderMedicine | null>;
  getHealth(): Promise<ProviderHealth>;
}
```

Each item preserves provider ID, provider record ID, region, source URL, source updated date and Medicare retrieved time. Each provider result distinguishes `ok`, `no_match`, `rate_limited`, `unavailable` and `not_configured`.

## 4. Provider integration behavior

### RxNav/RxNorm
- Use documented RxNav REST API only.
- Search normalized US terminology concepts; do not claim complete Indian brand coverage.
- Respect 20 requests/second/IP.
- Cache 12–24 hours as NLM recommends.
- RxNorm data follows NLM's monthly release schedule; source-record lookup time is not the same as catalogue release date.
- Source: https://lhncbc.nlm.nih.gov/RxNav/TermsofService.html

### openFDA
- Use documented `drug/label` endpoint and supported fields.
- Free API key is optional but should be server-side. Published limits: without key 240/minute and 1,000/day/IP; with key 240/minute and 120,000/day/key.
- API label data refreshed weekly.
- Mark output as US FDA labeling; not proof of India regulatory approval or Indian marketing status.
- Handle 404/no-result, 429, malformed payload and 5xx independently.
- Sources: https://open.fda.gov/apis/drug/label/ and https://open.fda.gov/apis/authentication/

### DailyMed
- Base URI: `https://dailymed.nlm.nih.gov/dailymed/services/v2/`
- Public REST service supports GET resources including drug names, NDCs, RxCUIs, SPL details and history.
- Use SPL set ID and latest label/version metadata where returned.
- Label as US SPL information.
- Source: https://dailymed.nlm.nih.gov/dailymed/app-support-web-services.cfm

### India official information
- NPPA Pharma Sahi Daam provides a live user-facing portal for market medicine prices, scheduled ceiling prices and TMR information.
- No documented public API was verified in this review. Do not scrape its page or call hidden browser endpoints. Link directly: https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine
- CDSCO/NLEM sources are official publications; import only permitted documents and store publication date, version, URL, checksum and import time. Never label a periodically imported PDF as live API data.

### Pharmacy data
Preferred order: participating merchant's documented stock API > permitted POI/map source for location-only discovery > no results with explanatory message. Never infer stock, open status or prices from a mapped place record.

## 5. Search orchestration

`GET /api/v1/medicine-intelligence/search?q=&region=IN&strength=&form=`

1. Validate query, page size, selected region and allowed filters.
2. Call enabled sources in parallel with bounded concurrency and provider-specific timeout.
3. Query local approved Indian reference index, if populated.
4. Normalize source fields without inventing missing values.
5. Deduplicate by stable source ID; only cross-source merge when ingredient + strength + form + route are demonstrably identical.
6. Return items and a status object for every source.
7. Distinguish no-match from outage.

Example response:
```json
{
  "items": [],
  "sources": [
    {"id":"rxnorm","region":"US","status":"ok","retrievedAt":"ISO-8601","sourceUpdatedAt":null},
    {"id":"openfda","region":"US","status":"rate_limited","retrievedAt":"ISO-8601"},
    {"id":"nppa","region":"IN","status":"link_only","url":"https://nppaipdms.gov.in/NPPA/PharmaSahiDaam/searchMedicine"}
  ],
  "coverage": {"requestedRegion":"IN","complete":false,"message":"Connected reference sources do not represent a complete Indian marketed-medicine catalogue."}
}
```

## 6. Cache and freshness model

Use provider + normalized query + region + parameters as cache key. Return:
- `retrievedAt`: when Medicare fetched the result.
- `sourceUpdatedAt`: source-reported update date, if present.
- `cacheStatus`: `live`, `cached`, `stale`.
- `sourceRegion`.

Suggested defaults (configurable and subject to terms):
- RxNorm: 12–24h (NLM recommendation).
- openFDA: 24h or provider validator/cadence aware; source is weekly updated.
- DailyMed: cache by SPL set ID/version and revalidate current version metadata.
- Official India documents: versioned import, not live.
- Pharmacy data: only cache according to partner feed terms and validity timestamps.

Use ETag/Last-Modified when supported. Add circuit breaker, request budget and per-user rate limits. A source error must not trigger tight retry loops.

## 7. Data model guidance

Inspect current migrations first and add only missing entities.

### Public/reference data
- `medicine_sources`: provider key, region, URL, terms URL, enabled status, health timestamps.
- `medicine_source_records`: source identifier, region, normalized identity and source metadata; only persist records where terms permit.
- `medicine_reference_imports`: source, document version, publication date, import time, checksum and record count.
- Existing `medicines`, `medicine_ingredients`, `medicine_information` should gain source ID, region, source record ID, source update/retrieval metadata as appropriate.

### Private user data
- `user_medications`: owner, linked catalogue ID nullable, user-entered name, confirmed instructions, status and timestamps.
- `prescriptions`: owner, private storage path, MIME, size, processing status and retention.
- `prescription_extractions`: candidate field, raw OCR snippet, parsed candidate, confidence if available, review status, confirmed value.
- `medication_reminders`: owner, confirmed medication ID, schedule, timezone, enabled and delivery channel/state.

Do not create pharmacy inventory or interaction tables until a real authorized feed/dataset is selected. Do not store file binaries in PostgreSQL.

## 8. Prescription OCR flow

```text
User selects file
  -> Next.js sends authenticated upload request
  -> NestJS verifies ownership, size/type and creates prescription record
  -> private Supabase Storage
  -> processing job to FastAPI (INTERNAL_SERVICE_TOKEN)
  -> PDF text extraction first
  -> Tesseract OCR for scanned PDF/images
  -> parse candidate medicine details
  -> store as unconfirmed extraction
  -> user compares original and candidate values
  -> explicit per-field confirmation
  -> only confirmed fields saved to My Medicines
```

- Validate magic bytes, extension, MIME, file size, page count and image dimensions.
- Run extraction in resource-limited worker.
- Treat OCR as untrusted; handwriting may be ambiguous.
- No dose/frequency/duration inference.
- Do not send prescription documents to external AI by default.
- Short-lived signed URLs only; no public bucket.

## 9. API routes (adapt to current prefix)

- `GET /api/v1/medicine-intelligence/search`
- `GET /api/v1/medicine-intelligence/medicines/:source/:recordId`
- `POST /api/v1/medicine-intelligence/compare`
- `GET /api/v1/medicine-intelligence/sources/status`
- `GET /api/v1/medicine-intelligence/prices/india` (returns official NPPA link and explanatory metadata)
- `POST /api/v1/medicine-intelligence/prescriptions`
- `POST /api/v1/medicine-intelligence/prescriptions/:id/process`
- `GET /api/v1/medicine-intelligence/prescriptions/:id/extractions`
- `POST /api/v1/medicine-intelligence/prescriptions/:id/confirm`
- CRUD `/api/v1/medicine-intelligence/my-medicines`
- CRUD `/api/v1/medicine-intelligence/reminders`

Private endpoints require Supabase JWT and backend ownership checks; RLS is a second boundary.

## 10. AI and clinical safety

- AI is optional and not in the data retrieval critical path.
- Search facts are provider-sourced; model must not invent catalogue fields, prices or safety warnings.
- If AI explains label text, keep source snippets, model/provider and disclaimer visible.
- Never use a general LLM as drug-interaction checker.
- Do not send identifiable prescription data to a third-party AI provider without explicit informed consent and privacy/legal approval.
- An OpenRouter model described as a decision/extraction model must not automatically be treated as a general chat/completion model; verify exact model endpoint/task support before selecting it.

## 11. Failure states

- 429: stop retries; show quota-limited source state and retry-after if present.
- 5xx/timeout: partial source result with unavailable state.
- no results: no-match for that source only.
- all sources down: provider outage, not “medicine does not exist.”
- US-only match for India query: show clear US region banner.
- wrong/uncertain product identity: show distinct source records rather than merging.

## 12. Security

- Keep API keys server-side; no `NEXT_PUBLIC_*` secrets.
- Private storage, short-lived signed URLs, JWT, ownership checks and RLS.
- Rate-limit searches, extraction and model calls.
- Avoid logging search text where sensitive and never log prescription text or tokens.
- File extraction limits and deletion/retention policy.
- Use content security controls when rendering source label HTML/XML; sanitize/convert to safe text.
