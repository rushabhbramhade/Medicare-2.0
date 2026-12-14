# Real-data sources and boundaries

Medicare AI only shows records returned by a connected source, or a record a
provider or reviewer submitted. It does not fabricate nearby hospitals,
ambulances, doctors, medicines, prices, or registry results.

## Medicine Intelligence

| Source | Region | Use | Terms / record |
| --- | --- | --- | --- |
| RxNav / RxNorm (`rxnav.nlm.nih.gov`) | US | Normalized names, ingredients, dose form, strength | https://www.nlm.nih.gov/research/umls/rxnorm/ |
| openFDA drug labels (`api.fda.gov`) | US | Label sections, manufacturer, prescription status | https://open.fda.gov/apis/drug/label/ |
| DailyMed (`dailymed.nlm.nih.gov`) | US | Label detail and official label record | https://dailymed.nlm.nih.gov/ |
| NPPA Pharma Sahi Daam (`nppaipdms.gov.in`) | IN | Official price portal, link-only | https://www.nppa.gov.in/ |

Every result carries `source.id`, `source.name`, `source.region`,
`source.retrievedAt`, `source.sourceUpdatedAt`, and a `sourceRecordUrl`. US
reference data does not establish Indian approval, availability, or prescribing
guidance. The UI shows that limitation next to the source block.

Search is cache-backed. If a source fails, the API returns the source status and
an error class instead of a partial fabricated result. `NPPA` is never queried
for a price; the app links to the official portal.

## Doctor Intelligence

| Source | Region | Use | Boundary |
| --- | --- | --- | --- |
| Medicare provider directory | IN | Provider-submitted profiles, clinics, schedules | Live |
| ABDM Healthcare Professional Registry (HPR) | IN | Credential enrichment | Adapter only; needs issued credentials |
| ABDM Unified Health Interface (UHI) | IN | Discovery and booking network | Adapter only; needs participant onboarding |
| NMC National Medical Register (NMR) | IN | Manual reviewer check | Reviewer records source and reference; no scraping |

A profile is published only after an authorized reviewer records an official
source, a reference, and a check date. The public label says what was checked
and when, and explicitly does not claim clinical competence or ongoing good
standing. `sourceType`, `sourceRecordId`, `fetchedAt`, and `validUntil` are
returned with profiles and availability.

## Emergency Intelligence

- 112 is the national emergency number.
- 108 is a public emergency ambulance number in many states. Availability and
  response time vary; the app presents it as a dialer action, not a dispatch.
- Nearby hospitals come only from Google Places/Geocoding. If Google is not
  configured or rejects the key, the UI shows an honest unavailable state and a
  Google Maps link. It never falls back to OpenStreetMap, Nominatim, or Overpass.
- The ambulance directory is admin-maintained. There are no demo ambulances in
  the shipped seed.

## Operational notes

- Apply `supabase/migrations/0004_source_provenance.sql` for the production
  schema. Local demos use the durable JSON store in `apps/api/.data`.
- Keep the Supabase service-role key in the API only.
- Never add a fixture record with a real-looking phone number or a real-looking
  price. Use the official source link instead.
