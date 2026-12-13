# Medicare AI — Medicine Intelligence UX/UI Design (Real-Data Edition)

## 1. Design goals

Preserve the current Medicare AI app shell, sidebar, top bar, typography, teal/navy palette, spacing and reusable components. The experience must make source, region, freshness and missing coverage easy to understand. Do not display demo medicines, fake prices, fake stock or fake pharmacies in production.

## 2. Medicine Intelligence home

Header:
- Title: Medicine Intelligence.
- Subtitle: “Search medicine references and understand where the information comes from.”
- Search input: brand, generic or active ingredient.
- Region selector default: India (IN).
- Actions: Search, Compare, Scan Prescription, My Medicines, Reminders, Official India Price Checker.

Show a coverage notice: “Connected public medicine databases do not provide a complete catalogue of every medicine marketed in India. Each result displays its source and region.”

## 3. Search results screen

Each result card displays only supplied fields:
- Product/display name.
- Brand/generic label if source identifies it.
- Active ingredient(s), exact strength and dosage form.
- Manufacturer where available.
- Source badge and region badge (e.g. RxNorm · US, openFDA · US, CDSCO import · IN).
- Medicare retrieval time and source update date where available.
- View details and Compare actions.

Never show fabricated price, stock, pharmacy availability, “approved in India” from US source, or AI-created warnings.

### Source health strip
States: Live, Cached, Stale, Temporarily unavailable, Not configured, No match. Partial success must be visible. A provider outage must not be shown as a no-results state.

### Empty state
“No matching records were returned by connected sources.” Show which sources were queried and their region. Do not say the medicine does not exist.

## 4. Medicine details page

Sections:
1. Product identity / source record.
2. Brand and generic terms.
3. Active ingredients, strengths, dosage form and route.
4. Source-backed label sections (if available).
5. Region/regulatory context.
6. Source URL and source update/retrieved timestamps.
7. Medical-information disclaimer.

US-only banner: “This is US label information. It does not establish Indian approval, Indian market availability or Indian prescribing guidance.”

India official resources: show source document title/date for approved imports. NPPA action opens official Pharma Sahi Daam portal. Do not show a generated in-app price without a verified API/feed.

## 5. Medicine comparison

- Select two actual source records.
- Desktop: side-by-side factual table.
- Mobile: stacked cards or horizontal-scroll table with accessible labels.
- Compare ingredient, exact strength, dosage form, route, brand/generic, manufacturer, region and source.
- Highlight differences only when both values exist.
- Unknown is not a match.
- Persistent caution: similarity does not mean safe substitution or interchangeability; consult pharmacist/prescriber.

## 6. Prescription scanner

States: Empty, File selected, Uploading, Stored privately, Extracting, OCR in progress, Extraction complete, Needs review, Failed, Unsupported, Confirmed.

Desktop: original document and extracted candidates side-by-side. Mobile: accessible tabs between document and fields.

For every candidate show:
- Original OCR text/snippet.
- Candidate medicine name/strength/instructions.
- Confidence if OCR engine provides it; otherwise “Confidence unavailable.”
- Editable value.
- Confirm / Reject / Needs professional review.

No candidate is saved to My Medicines before explicit user confirmation. If dose, frequency or duration is unclear, leave blank and mark as needing review.

## 7. My Medicines

Tabs: Active, Paused, Completed, Archived. Show a source classification badge:
- Catalogue linked.
- Prescription confirmed by user.
- User entered / unverified.

Show only user-confirmed instructions. Provide edit, pause, archive and delete. Do not auto-suggest dosage or schedule.

## 8. Reminders

- User enters exact times, days, start/end date and timezone.
- Clearly identify delivery channel: in-app, browser notification (permission granted), or configured server notification.
- Show permission and delivery state.
- Do not say “delivered” when only scheduled.
- Allow disable/delete.
- Avoid exposing medicine name on lock screen unless user opts in.

## 9. Pharmacy finder

If there is only map/POI data, show place name/address, source, last retrieved time and Directions. Phone only if source provides it. Add visible note: “A map listing does not confirm stock, price or current opening status. Contact the pharmacy before travelling.”

Only participating pharmacy feeds may provide stock/price/open state, and each such value must display the merchant source and update time. Without a source, hide the field.

## 10. Accessibility and responsive behavior

- Accessible form labels, errors, focus states and status announcements.
- Source/status chips use text, not color alone.
- Tables become stacked cards or accessible scrolling on mobile.
- Prescription confirmation is keyboard-operable.
- Loading progress must not show a fake percentage.
- External links have descriptive accessible labels.
