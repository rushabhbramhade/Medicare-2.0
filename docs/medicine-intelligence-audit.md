# Medicine Intelligence — Real-Data Phase 0 Audit

Date: 2026-12-13

## Existing implementation

- Pages: `/medicines`, `/medicines/[id]`, `/medicines/compare`, `/medicines/prices`, `/medicines/my`, `/medicines/prescriptions`.
- API: `apps/api/src/medicine/medicine.controller.ts`, `medicine.service.ts`, `medicine.dto.ts`.
- Store: private per-user JSON keys for My Medicines, prescriptions and reminders.
- Existing schema: `0003_intelligence_modules.sql` has `medicine_catalog`, `user_medicines`, `prescription_uploads`, `medication_reminders`.
- OCR: FastAPI `/medicine/prescription/extract` with PDF text extraction and local Tesseract.

## Problems found

- Search, details and comparison read `medicine.seed.ts`, a 14-record demo catalogue. Production search has no real source.
- Every result is labelled `Demo record`; there is no source/region/freshness status.
- No source adapter for RxNav/RxNorm, openFDA or DailyMed.
- No partial-provider, rate-limit, timeout, no-match or cached-state handling.
- Price references are generic NPPA/CDSCO home-page links; no official Pharma Sahi Daam action.
- Prescription upload trusts the client MIME type; magic bytes are not validated.
- Extraction candidates are editable but the confirmation payload does not record per-candidate review status.
- My Medicines does not classify records as catalogue-linked, prescription-confirmed or user-entered.
- No source-health diagnostics endpoint.

## Live source checks performed

| Source | Check | Result |
|---|---|---|
| RxNav | `GET https://rxnav.nlm.nih.gov/REST/drugs.json?name=paracetamol` | `200`, concept groups returned |
| openFDA | `GET https://api.fda.gov/drug/label.json?search=openfda.generic_name:"acetaminophen"&limit=1` | `200`, label results returned |
| DailyMed | `GET .../services/v2/spls.json?drug_name=acetaminophen&pagesize=1` | `200`, SPL records returned |
| DailyMed packaging | `GET .../services/v2/spls/{setid}/packaging.json` | `200`, active ingredients and strengths returned |
| NPPA | Public portal reviewed | No documented public integration API confirmed; use direct link only |

## Decisions

- Query the three public reference APIs on demand from NestJS, in parallel, with timeouts and a 12–24 hour cache.
- Keep US and India scopes explicit. US label data never means Indian approval or availability.
- Use NPPA Pharma Sahi Daam as an outbound link only.
- Disable the demo catalogue in production by default; fixtures remain test-only.
- Keep pharmacy discovery location-only unless a participating merchant feed exists.
- Keep interaction checking disabled.
