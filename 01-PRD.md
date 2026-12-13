# Medicare AI — Doctor Intelligence PRD (Real-Data Edition)

**Product:** Medicare AI 2.0  
**Module:** Doctor Intelligence  
**Market:** India  
**Status:** Proposed implementation specification  
**Goal:** Real doctor discovery, trustworthy profile information, provider-managed live appointment availability and concurrency-safe booking. No fabricated/demo doctors or slots.

## 1. Product decisions and real-data constraints

There is no single confirmed, free, nationwide public API that provides every Indian doctor's complete public profile, verified clinic details, fees and live bookable slots. Implement a layered source strategy rather than presenting a demo directory as live data:

1. **Medicare provider directory:** doctors/clinics explicitly onboarded to Medicare submit and maintain their public profiles and appointment schedules. This is the dependable MVP source that can be built without buying a directory API.
2. **ABDM HPR:** official Healthcare Professionals Registry documentation describes APIs including doctor search and profile retrieval for eligible ecosystem participants. Use only after the project has completed the current official sandbox/access process and been issued credentials. HPR is a professional registry, not a source of clinic hours, fees, reviews or appointment slots.
3. **NMC National Medical Register (NMR):** public search portal allows searches using doctor name, state medical council registration number, year, NMR ID and state medical council. Treat this as an official verification reference. Do not assume a documented open API exists; do not scrape the portal or reverse-engineer private endpoints. Provide an auditable manual review workflow until a supported API is documented and access is granted.
4. **ABDM UHI:** an open protocol intended to connect end-user applications with participating health service providers for discovery, appointment booking and other services. An open specification or sandbox is not proof that live providers are present or that Medicare has production access. Integrate only against the exact current protocol version and after onboarding/access.

Every result must show its source, scope and last-updated/checked time. “Live” must mean that a participating provider or authorized network returned the data in the current request, not simply that Medicare read a database row.

## 2. Product vision

Help patients find real doctors, understand what information has and has not been verified, see currently published availability from participating clinics, request an appointment and track the actual provider decision.

## 3. Users and permissions

### Patient
- Search doctors by name, specialty, location, language and consultation type where data exists.
- View public profile and source/verification status.
- View live slots from providers that participate in Medicare or an authorized network.
- Request, cancel and track own appointments.

### Doctor / clinic provider
- Apply for a provider account and submit professional identity/registration information.
- Manage own public profile and clinic locations.
- Publish weekly schedules, exceptions and one-off available slots.
- Accept or decline own appointment requests.

### Admin / verification reviewer
- Review provider onboarding and evidence.
- Record official-source/manual verification with timestamp and evidence reference.
- Publish, suspend or archive profiles.
- Review audit history. No admin action may be anonymous or unaudited.

## 4. Goals and non-goals

### Goals
- Search only real records from Medicare providers or authorized sources.
- Distinguish registry verification from profile completeness and clinic validation.
- Provide live availability for participating providers.
- Prevent two patients from reserving the same slot.
- Show participating clinic locations on the existing map when coordinates are available. The map is a visualization layer, not a doctor-data source.
- Use in-app notifications as the free-first primary channel.
- Work honestly when external APIs or network participants are unavailable.

### Non-goals
- Complete nationwide doctor coverage guarantee.
- AI-generated doctor profiles, qualifications, fees, reviews or slots.
- Scraping NMR/HPR portals or undocumented APIs.
- Claiming a registry match validates clinic address, fees or current practice status.
- Guaranteed live slots for clinics that do not integrate.
- AI diagnosis, prescription or emergency clearance.

## 5. Data source and capability matrix

| Source | Useful data | How current? | Access/cost reality | Use in Medicare |
|---|---|---|---|---|
| Medicare provider records | Provider-entered profile, clinic and schedules | Updates when provider saves; live query from Medicare DB | No external directory fee; requires doctor onboarding and operational review | MVP searchable directory and availability |
| ABDM HPR | Registered healthcare-professional identity/profile fields and identifiers | Registry-backed; depends on registry changes and authorized API access | Official ABDM ecosystem APIs; apply to sandbox/access and meet current production requirements | Official registry verification/enrichment, not slots |
| NMC NMR portal | Search of registered medical practitioners by name, state council registration, year, NMR ID and council | Portal shows a last-updated date; not a live clinic schedule | Public portal; no documented general public search API confirmed | Manual admin verification reference only unless supported API becomes available |
| ABDM UHI | Discovery and transaction messages with participating health service providers | Network/provider response at query time | Open protocol/specification; sandbox/production onboarding and provider participation required | Optional external live discovery and booking adapter |
| Gemini specialty helper | Possible specialty suggestions from patient text | Generated at request time; not verified factual data | Existing provider quota/terms apply | Optional assistant only; never doctor data source |

## 6. Functional requirements

### DOC-01 — Doctor/provider onboarding (P0)
- Doctor submits full professional name, system of medicine, registration body, registration number, HPR ID/NMR ID if applicable, qualifications, specialty, clinic, public contacts and consent to verification.
- Provider account is `pending_review` until an authorized review succeeds.
- Doctor cannot self-set `verified` or publish credentials as verified.
- Do not seed fictitious production providers. Development fixtures must be marked and isolated from production builds.

**Acceptance:** only approved real provider records appear in public search; each record has source/provenance and an update timestamp.

### DOC-02 — Credential checks (P0 manual; P1 API)
- Use an authorized HPR API adapter only after credentials and access are issued.
- Until then, admins manually check the NMC NMR portal or relevant State Medical Council source where permitted.
- Store source, identifier checked, result, reviewer, checked time and private evidence reference.
- Verification statuses: `not_submitted`, `pending`, `verified_via_hpr`, `checked_against_nmr`, `unable_to_verify`, `rejected`, `suspended`, `stale`.
- Do not use a generic `verified` label without stating what was checked.

**Acceptance:** every verified/check state has an audit trail and an explicit scope. Expired/stale evidence is not presented as current.

### DOC-03 — Doctor search (P0)
- Search by provider name, specialty, city/locality, supported radius, system of medicine and language (only if provided).
- Use Medicare provider directory as default MVP source.
- Query UHI only after official participant onboarding and provider network connection.
- Use HPR for identity/registry enrichment, not for schedules or fees.
- Merge by stable registry/provider IDs; avoid fuzzy merging of different doctors.
- Paginate and rate-limit.
- Empty provider result means “no matches in connected sources,” not “no doctors exist.”

### DOC-04 — Public doctor profile (P0)
Display only sourced fields: professional name, specialties, qualifications, registration status and scope, languages, experience if doctor-supplied, clinics, public contacts, consultation type, fee if current/provider supplied, source and last-updated date. Hide private registration documents, reviewer notes and personal email/phone unless explicitly public.

### DOC-05 — Live appointment availability (P0 for Medicare doctors)
**Medicare-managed provider flow:** doctor manages weekly schedule, date exceptions and closures in a provider portal. Backend materializes or computes slots in the clinic timezone and stores UTC instants. Patient query fetches current slots and returns `fetchedAt` and source `medicare_provider`.

**UHI flow (P1/access-dependent):** send the protocol-defined availability/discovery request to the participating provider network. Process asynchronous callbacks, message IDs and provider results. A search response is an offer, not a reservation. Revalidate/select/init/confirm using the applicable protocol lifecycle.

- Display availability only if returned by an active provider schedule or current provider response.
- Revalidate slot immediately before reservation.
- Use transaction/row lock/unique exclusion constraint and idempotency key.
- Never call a slot confirmed until provider acceptance/confirmation is stored.

### DOC-06 — Booking workflow (P0)
1. Patient selects a real available slot.
2. Backend verifies JWT, patient identity, doctor, clinic, slot and policy.
3. Database transaction atomically claims/reserves the slot and creates appointment request.
4. Initial state is `pending`/`requested` until doctor/provider confirms.
5. Doctor accepts/declines from protected portal, or UHI callback confirms the external booking.
6. Persist status change and create notification event.
7. Email is optional and best-effort; the booking remains valid even if email fails.
8. Patient sees exact state: `requested`, `confirmed`, `declined`, `cancelled`, `completed`.

### DOC-07 — Doctor comparison (P1)
Compare only available factual fields: specialty, qualifications, clinic, consultation type, fee, languages, source/verification state and next available slot. No ungrounded “best doctor” ranking, fabricated reviews or synthetic ratings.

### DOC-08 — AI specialty suggestion (P1)
- Use controlled specialty taxonomy.
- Deterministic mapping can provide a no-cost fallback; existing Gemini integration may optionally improve natural-language suggestions if quota/privacy terms allow.
- AI output must map to valid specialty IDs supplied by backend.
- NestJS performs real doctor search after the user chooses a specialty.
- AI never generates doctor/clinic/slot data.
- Emergency language bypasses routine suggestion and advises urgent local care.

### DOC-09 — In-app and email notifications (P0 in-app; P1 email)
Persist booking-created, accepted, declined, cancelled and changed events. Use DB-backed notifications and existing Supabase Realtime if supported by current project plan; otherwise poll. Email may be sent after the appointment transaction commits through an existing Nodemailer/SMTP configuration, but delivery is best-effort and must not block or undo the booking. Gmail SMTP is a demo/early-testing option with provider limits, not a production deliverability guarantee. SMS/WhatsApp are not required for free MVP.

### DOC-10 — Clinic map (P1)
Display clinic markers using the current Medicare map package and configured tile provider (reuse existing Leaflet/OpenStreetMap implementation if present). Coordinates must come from a provider profile, verified facility source or an explicit geocoding process with review. Map pins must not imply that a clinic is open or accepting appointments.

## 7. Freshness and transparency contract

Every result/slot should include as applicable:
- `sourceType`: `medicare_provider`, `hpr`, `nmr_manual`, `uhi_provider`.
- `sourceRecordId`.
- `sourceCheckedAt`.
- `profileUpdatedAt`.
- `availabilityFetchedAt`.
- `availabilityValidUntil` if provider returns an expiry.
- `clinicTimezone`.
- `verificationStatus` and safe explanatory label.

UI labels:
- `Live provider response` — fresh provider response during this search.
- `Updated by clinic` — provider-maintained schedule/profile.
- `Checked against NMC NMR` — manual check with date.
- `Verified via HPR` — only after successful authorized API result.
- `Not verified`, `Unable to verify`, `Stale`, `Availability unavailable`.

## 8. Success metrics

- Search results with traceable source.
- Percentage of provider profiles with a recent verification check.
- Live slot query success and median latency.
- Double-booking count (must be zero).
- Pending request response time.
- Number of provider profiles actually onboarded.
- No production demo records.

## 9. Release acceptance gate

Do not describe Doctor Intelligence as nationwide real-time until coverage evidence supports it. MVP is real when Medicare has actual provider onboarding, current clinic-maintained slots, atomic booking and clear source/freshness labels. HPR/UHI production availability is a separate integration milestone requiring official access.

## 10. Official references

- NMC National Medical Register search: https://nmr.nmc.org.in/search-doctor
- ABDM official portal: https://abdm.gov.in/
- ABDM Health Facility Registry: https://facility.abdm.gov.in/
- ABDM published HPR description and sandbox guidance: https://abdm.gov.in/strapicms/uploads/HIP_HIU_Guidelines_f85df336ec.pdf
- ABDM UHI public repository/specification: https://github.com/NHA-ABDM/UHI
- ABDM sandbox: https://sandbox.abdm.gov.in/
