> **Superseded:** The SMSAlert and Firebase integrations described in this document were removed. Emergency helper alerts now use Twilio Programmable SMS. See [`docs/emergency-sms.md`](docs/emergency-sms.md) and `MEDICARE_AI_EMERGENCY_SOS_IMPLEMENTATION_SPEC.md`.

# Medicare AI — Emergency Intelligence with SMSAlert

> **Document type:** Product Requirements Document (PRD) + System Architecture + UX/UI Design + Database/API Design + Implementation Phases  
> **Version:** 1.0  
> **Date:** 14 December 2026  
> **Status:** Implementation specification for OpenHands; inspect the existing repository before implementation  
> **Primary market:** India  
> **Primary SMS provider:** SMSAlert (`smsalert.co.in`)  
> **Map/place provider:** Google Maps Platform only  
> **Primary automated notification:** SMSAlert SMS; Firebase Cloud Messaging (FCM) remains an additional channel when configured  
> **Removed from this feature:** WhatsApp Click-to-Chat and WhatsApp Cloud API

---

## 0. Instructions for OpenHands / AI Coding Agents

This document is the implementation source of truth for the Medicare AI Emergency Intelligence feature after replacing WhatsApp with SMSAlert.

### 0.1 Mandatory repository-first workflow

Before writing code:

1. Read this entire document.
2. Inspect the current repository, branch, package manager, monorepo layout, frontend framework, backend framework, authentication, database, migrations, API conventions, queue/job system, environment-variable validation, deployment setup, and existing Medicare AI UI components.
3. Read the existing Emergency Intelligence PRD/architecture document in the repository, if present. Reconcile it with this updated SMSAlert specification.
4. Reuse the existing frontend, backend, authentication, database, design system, maps integration, logging, and job infrastructure. Do not create a second backend, database, authentication system, or design system.
5. Confirm whether the project is a website, PWA, native Android app, or a combination. The default target is the existing web/PWA application.
6. Produce a short repository audit before implementation, identifying the actual files/modules that will be changed.
7. Implement in the phases below. Run the existing lint, type-check, unit, integration, and build commands after relevant changes.
8. Do not report a feature as complete unless it is implemented, tested, and connected to the real provider/API. Do not replace integrations with demo data, mock success, hardcoded hospital details, or fake notification results.

### 0.2 Secrets and SMSAlert credentials

- The user has created an SMSAlert API key. Do not ask the user to paste it into chat, commit it, print it in logs, or put it in frontend code.
- Check the repository's existing `.env` / secrets configuration. If the key is not present locally, add only a placeholder to `.env.example` and tell the user to add the real value locally.
- Never expose the SMSAlert key or a generated integration URL containing credentials to the browser.
- Never commit `.env`, service-account JSON, API keys, DLT credentials, or provider secrets.
- Treat the SMSAlert Structured Template Integration URL and generated request body as provider configuration. The exact URL, payload shape, field names, and any template identifiers must come from the user's SMSAlert dashboard. Do not invent them.
- If the Structured Template page provides an Integration URL and JSON body, use that exact contract. Do not silently replace it with a generic endpoint payload.
- SMSAlert also documents the standard REST endpoint `https://www.smsalert.co.in/api/push.json`. Use it only if the account configuration is intended for that endpoint or SMSAlert support confirms it is the correct endpoint for the configured template. Do not assume the Structured Template integration has the same body schema as `push.json`.

### 0.3 Product rules that must never be violated

1. The patient's only action during the emergency flow is pressing the SOS control (apart from granting OS/browser location permission if it has not already been granted). The system sends the SMS automatically. The patient must not need to open SMS, copy text, press Send, or manually select the helper.
2. The helper does not need WhatsApp or a Medicare installation to receive the SMS. A valid mobile number, permitted SMS route, carrier coverage, correct DLT configuration, and available provider credits are still required.
3. Create the emergency event durably before slow Google Places lookups or notification-provider calls.
4. Do not wait indefinitely for GPS, geocoding, hospital phone details, or ambulance-directory lookup. Keep the emergency action and Call 112 option available throughout.
5. Do not claim an SMS is delivered based only on an accepted API request. Use an SMSAlert delivery report (DLR) or an explicit provider delivery state.
6. Do not claim an ambulance is dispatched. Medicare only displays contact details and helps the user/helper contact the provider.
7. Do not claim a hospital has emergency beds, ICU, oxygen, trauma capability, or current capacity unless an independently verified live source provides that information.
8. Do not fabricate patient location, address, hospital, hospital phone number, or ambulance contact number.
9. Do not send duplicate SOS SMS messages because of rapid taps, frontend retries, worker retries, or webhook replays.
10. Preserve privacy: share only required emergency details with the patient's configured helper, with consent and event-scoped authorization.
11. Do not use OpenStreetMap, OSM tiles, Nominatim, Overpass, or OSM-derived services. Google Maps Platform / Google Maps URLs only.
12. Do not use WhatsApp, WhatsApp Web automation, unofficial WhatsApp APIs, or a manual WhatsApp link in this feature. WhatsApp has been removed from the agreed scope.

### 0.4 Known provider integration facts

SMSAlert's Structured Template guide says to create the structured template, select the sender ID, add variables and message content, then use the Integration URL action to obtain an API URL and JSON request body. The generated URL/body are copied into a client such as Postman and the mobile number and variable values are replaced with test values.

SMSAlert's current REST guide documents `https://www.smsalert.co.in/api/push.json` with `apikey`, `sender`, `mobileno`, and `text`, plus optional `reference` and `dlrurl`. A success response indicates that the provider accepted/scheduled the message; it is not proof that the handset received it. Save provider batch/message identifiers and use DLR.

References are listed in Section 31. Re-check provider documentation and the user's dashboard before coding because provider payloads and DLT requirements can change.

---

# PART A — Product Requirements Document (PRD)

## 1. Product overview

### 1.1 Feature name

**Medicare AI — Emergency Intelligence / Emergency SOS (SMSAlert edition)**

### 1.2 Purpose

Emergency Intelligence allows a registered Medicare AI patient to press SOS and automatically send a detailed emergency SMS to their pre-configured helper. Medicare captures the patient's current GPS location, resolves a readable address, discovers a nearby hospital using Google Places, obtains the hospital's phone number where available and permitted, looks up a verified ambulance contact from Medicare's own directory, then sends the resulting information through SMSAlert.

The helper receives the message as an ordinary SMS. The helper can use the patient location and hospital map links, call the patient, contact the hospital or ambulance provider, and call India's emergency number 112 when necessary.

FCM remains an additional notification channel for helpers who have registered a Medicare app/PWA installation and enabled notifications. SMSAlert is the primary automatic notification channel in this specification.

### 1.3 Core product promise

**Patient presses SOS once → Medicare creates an emergency event → automatically captures the current location → automatically finds nearby emergency resources → automatically sends the prepared SMS to the configured helper.**

The user must not manually create, copy, review, or send the SMS during the emergency flow.

### 1.4 Problem statement

During an emergency, a patient may not be able to search for a contact, explain their current location, find the nearest hospital, find a reliable ambulance number, or manually compose a message. Medicare should automate the communication and information-gathering steps after one SOS action.

### 1.5 Target users

| User | Responsibility | Main need |
|---|---|---|
| Patient | Registered Medicare AI user | Activate SOS and automatically alert a trusted helper |
| Helper / emergency contact | Person pre-configured by the patient | Receive patient details, current location, nearest hospital details, and ambulance contact by SMS |
| Medicare administrator | Authorized operator | Maintain verified ambulance contacts and inspect provider/notification failures |

### 1.6 MVP scope

| ID | Capability | Required behaviour |
|---|---|---|
| EI-01 | Emergency profile | Patient stores helper name and phone number; consent is recorded |
| EI-02 | Patient identity | Fetch patient name and phone from the authenticated Medicare account/profile |
| EI-03 | One-action SOS | Patient presses SOS once; SMS sending is automatic |
| EI-04 | Durable event | Backend creates an emergency event with an idempotency key |
| EI-05 | GPS capture | Capture latitude, longitude, accuracy, and timestamp using device location permission |
| EI-06 | Address resolution | Resolve coordinates to a readable address through Google Geocoding when enabled |
| EI-07 | Patient map link | Generate a Google Maps URL from coordinates |
| EI-08 | Nearby hospital discovery | Use Google Places API (New) to discover nearby hospitals around the patient location |
| EI-09 | Hospital details | Include hospital name, address, phone number when available, and Google Maps link |
| EI-10 | Ambulance contact | Match a current verified ambulance contact from Medicare's own directory |
| EI-11 | Automatic SMS | Send one approved, dynamically populated SMS to the helper through SMSAlert without a user Send action |
| EI-12 | FCM additional alert | Send a push notification if helper has a registered, notification-enabled Medicare device |
| EI-13 | Delivery tracking | Store SMSAlert request response and final DLR state separately |
| EI-14 | Helper details access | Provide an authenticated or short-lived protected emergency details page as a supplementary view |
| EI-15 | False-alarm cancellation | Patient may cancel; send a cancellation SMS using a separate approved template when available |
| EI-16 | History and audit | Store event, location, notification attempts, provider references, delivery statuses, access, and cancellation |
| EI-17 | Resilience | Continue emergency actions when GPS, Google APIs, SMSAlert, FCM, or internet is unavailable |
| EI-18 | Admin directory | Authorized admins add, verify, update, deactivate, and audit ambulance contacts |

### 1.7 Explicit non-goals

The MVP does not:

- Dispatch an ambulance or guarantee ambulance availability.
- Guarantee hospital bed, ICU, doctor, oxygen, or emergency department availability.
- Diagnose, triage, or recommend treatment.
- Automatically place a telephone call.
- Track the patient's GPS continuously by default.
- Guarantee SMS delivery if the helper's phone is switched off, out of coverage, invalid, blocked, or subject to carrier/provider rejection.
- Guarantee delivery in airplane mode, with no mobile network, no provider credits, a blocked route, invalid DLT setup, or provider outage.
- Send WhatsApp messages.
- Include a manually initiated SMS composer as the primary SOS experience.

### 1.8 Platform assumptions

- Reuse the existing Medicare AI frontend, backend, authentication, PostgreSQL (or current relational database), deployment and UI conventions.
- The current project may use React/Next.js and Node.js, but OpenHands must inspect and confirm the actual repository before implementation.
- Web/PWA is the default platform unless a native Android app already exists.
- Browser GPS requires HTTPS and user permission.
- Helper number is a required phone field; no WhatsApp number is required for this feature.
- Google Maps Platform is the only map/place source in this feature.
- SMSAlert account/API key is available to the project owner. The exact Structured Template integration URL and JSON request format must be copied from the configured SMSAlert dashboard, not guessed by the coding agent.

---

## 2. User journeys

### 2.1 One-time setup journey

1. Patient signs into Medicare AI.
2. Patient opens Emergency Contacts.
3. Patient enters helper name and mobile number (E.164 normalized, India default `+91`).
4. Patient confirms that the helper has agreed to be the emergency contact and to receive the patient's emergency information/location.
5. Medicare saves the contact securely.
6. Patient sees whether the helper is configured. FCM readiness is shown separately and is not required for SMSAlert delivery.
7. Project administrator configures SMSAlert API credentials, DLT sender/header, approved templates, PE–TM chain, URL/callback-number whitelisting and provider delivery reports. This is system setup, not a manual emergency action by the patient.

### 2.2 Emergency journey

1. Patient presses the prominent SOS button.
2. Frontend prevents repeated activation and submits an authenticated emergency request with an idempotency key.
3. Backend durably creates the event immediately, even if location is still pending.
4. Device location is captured with permission. If already captured by the SOS request, it is attached to the event; otherwise a location update is submitted when available.
5. Backend triggers parallel enrichment jobs: reverse geocoding, Google Places hospital discovery/details, and Medicare ambulance-directory lookup.
6. Backend composes the exact approved SMS template using real values from the patient profile, event location, Google services, and verified ambulance directory.
7. Backend sends the SMS automatically through SMSAlert's Structured Template integration.
8. FCM is sent as an additional channel if configured and the helper has a registered device.
9. Backend stores provider acceptance, provider batch/message references, and notification status.
10. SMSAlert DLR webhook or supported report-pull process updates final delivery status.
11. Patient sees the emergency event status; the UI never confuses provider acceptance with handset delivery.
12. Helper receives the SMS and can use the included information to contact assistance.

### 2.3 Important timing behaviour

The event must be created before slower service lookups. Do not wait indefinitely for Google APIs.

Recommended strategy:

- Start GPS capture immediately on SOS.
- Start hospital, geocoding, and ambulance lookup as soon as a usable location is available.
- Use a configurable short enrichment deadline (initial engineering target: 8 seconds after a usable coordinate is available; this is a tunable target, not a provider SLA).
- If all required information arrives within the deadline, send the full-information SMS once.
- If one or more provider lookups exceed the deadline or fail, send the approved fallback SMS template containing the best verified information available and clearly indicating unavailable fields. Do not insert arbitrary placeholder text into DLT variables tagged as phone numbers or URLs.
- If late information arrives, send a second update only if a separately approved update template exists and the product configuration explicitly permits it. Deduplicate updates. Do not silently send repeated full alerts.
- FCM can be sent as soon as the event and helper device are resolved; its push should link to the protected event page. Do not make SMS wait for FCM or vice versa.
- Call 112 and user-initiated call actions must remain available independently of location and notification processing.

### 2.4 One SMS versus follow-up SMS

Default behaviour: aim for **one complete SMS** per SOS event, including patient, location, nearest hospital and ambulance information.

If required data is unavailable by the configured deadline, use an approved fallback template. A follow-up message is permitted only when the follow-up template has separately passed DLT approval and `EMERGENCY_SMS_SEND_FOLLOWUP=true` is enabled.

Do not send one immediate partial SMS plus one full SMS by default; this creates extra cost and can confuse the helper.

---

## 3. Emergency SMS content specification

### 3.1 Required dynamic values

The current SMSAlert Structured Template setup contains these nine logical variables. Preserve their exact names unless the existing SMSAlert generated request body requires a different mapping:

| Variable | Source | Validation |
|---|---|---|
| `patient_name` | Authenticated patient's saved profile | Non-empty, length-limited, escaped as plain text |
| `patient_phone` | Patient's verified/profile phone | Normalized E.164; only the patient's own callback number |
| `patient_location` | Google Geocoding result or labelled coordinates fallback | Never invent address; label coordinates if geocoding unavailable |
| `patient_map_url` | Google Maps URL built from captured coordinates | Valid HTTPS Google Maps URL; use approved/whitelisted domain |
| `hospital_name` | Google Places result | Real result from current event coordinates |
| `hospital_address` | Google Places result | Real returned formatted address |
| `hospital_phone` | Google Place Details if permitted and available, or verified Medicare directory | Normalize and validate; do not infer/guess |
| `hospital_map_url` | Google Maps URL or valid Google Places Maps URI | Valid HTTPS Google Maps URL; domain whitelisted |
| `ambulance_phone` | Active, recently verified Medicare ambulance directory entry | Verified provider phone only; do not use an unverified listing |

The helper recipient is the `helper_phone_e164` stored in the patient's emergency contact profile. It is not a tenth message-body variable and must not be mistaken for the patient's own phone.

### 3.2 Proposed full emergency SMS body

The text below is the agreed logical content. The exact registered DLT content must remain byte-for-byte/punctuation-consistent with the approved template. OpenHands must not change the production template body without an updated DLT approval.

```text
MEDICARE AI - EMERGENCY ALERT

A patient needs emergency assistance. Please contact them immediately.

PATIENT DETAILS
Name: ##patient_name##
Phone: ##patient_phone##

CURRENT LOCATION
Address: ##patient_location##
Google Maps: ##patient_map_url##

NEAREST HOSPITAL
Hospital Name: ##hospital_name##
Address: ##hospital_address##
Phone: ##hospital_phone##
Google Maps: ##hospital_map_url##

AMBULANCE
Emergency Contact: ##ambulance_phone##

For India emergency assistance, call 112.
Please contact the patient immediately.
```

### 3.3 Template/DLT requirements

- The Structured Template record created in SMSAlert is not, by itself, proof that the exact message is approved on the operator DLT platform. Confirm both provider-side structured configuration and DLT approval.
- Confirm the approved sender/header, Principal Entity (PE) ID, registered content template ID, provider/telemarketer chain, message category, URL whitelist, and callback-number whitelist.
- Every variable must be pre-tagged with its permitted content type/purpose according to the operator's current DLT workflow. URL variables must be treated as URL variables; phone/callback fields must use the approved callback-number type; names and addresses must use the relevant approved text types.
- More than three variables require the applicable special approval/justification process. TRAI's 12 May 2023 direction states that more than three variables may be permitted in special circumstances with justification, pre-tagging, and at least 30% fixed content. The 18 November 2025 direction mandates pre-tagging of every variable. Do not assume nine variables are automatically approved just because SMSAlert accepted them in its dashboard.
- Only use whitelisted URLs and callback numbers. Do not dynamically insert arbitrary domains or phone numbers into approved templates.
- Use the message category confirmed by SMSAlert and the selected access provider. Do not hardcode the category as `transactional` without confirmation. Emergency alerts for a service relationship may need an applicable service category depending on the legal/provider rules.
- Keep a separate approved fallback template for missing hospital/ambulance data. Never put the words `Not available` inside a variable tagged specifically as a telephone callback number unless the DLT provider confirms that such value is allowed.
- If the user has only one approved template and mandatory values are absent, do not fabricate values or submit a DLT-mismatching body. Use a separately approved fallback, or mark SMS send as blocked due to template/data requirements while preserving FCM/call actions.

### 3.4 Fallback template scenarios

At minimum, design and support one approved fallback template where some provider-derived data may be missing. The exact fallback text and variables must be separately registered/approved before production.

Recommended variants for DLT-safe handling:

- Full: patient + location + hospital name/address/phone/map + ambulance phone.
- No verified ambulance contact: hospital details included; fixed message states that no verified local ambulance contact is available and instructs helper to call 112. Do not pass a sentence into `ambulance_phone` if it is tagged as a callback number.
- No hospital phone: hospital name/address/map included; fixed message says hospital phone is unavailable. Ambulance phone included if verified.
- No nearby hospital result: patient/location/Google Maps + verified ambulance phone + fixed 112 instruction; no fake hospital fields.
- No usable GPS: patient identity + explicit location-unavailable wording through a separately approved template; do not use old GPS as current location.

If many template variants are too complex for the provider account, use a compact approved SMS with a secure event link as fallback. The secure event page can contain the complete set of available details.

### 3.5 SMS length and cost

- Emergency SMS can be multi-part due to length, especially with full addresses and map URLs.
- SMS cost is based on provider billing/segments and route; do not assume one SOS equals one SMS credit.
- Estimate character encoding and segment count where practical, but provider billing is authoritative.
- Prefer GSM-compatible English text and avoid emoji to reduce Unicode segmentation, while retaining all required content.
- Do not shorten/truncate a Google Maps link or remove a critical phone number just to hit one segment.
- Add application-side maximum message length and template validation aligned with the approved template.
- Record estimated segments if the provider reports them; record actual provider credits/segments when available.

---

## 4. Functional requirements

### FR-01 — Emergency contact profile

Required inputs:
- Helper name.
- Helper phone number.
- Relationship (optional).
- Consent confirmation that the helper agrees to be an emergency contact and receive emergency location/callback information.

Requirements:
- Normalize Indian numbers to E.164 (`+91...`) using the existing phone library/convention.
- Store the helper number as the SMS recipient.
- Do not require a helper WhatsApp number.
- Do not require helper Medicare registration for SMS delivery.
- Show FCM readiness separately: available only when helper is registered and has notifications enabled.
- Let patient update/deactivate the emergency contact.
- Store consent timestamp and actor.
- Mask number in ordinary UI/logging.

Acceptance criteria:
- Patient can save/update/remove only their own emergency contact.
- Blank, malformed, or unconsented helper contact cannot be used for emergency SMS.
- No other patient can read the helper number.

### FR-02 — SOS event creation

Requirements:
- Large, accessible SOS button.
- Authenticated backend request.
- Client-generated idempotency key.
- Create event even when GPS fails or is pending.
- Prevent multiple active events for the same patient unless existing product explicitly supports parallel incidents.
- Show `Emergency request started` only after event creation is confirmed.
- Keep immediate call actions accessible.

Acceptance criteria:
- One user SOS activation creates one durable event.
- Duplicate tap/network retry with the same idempotency key does not create duplicate SMS jobs.
- If backend cannot create the event, show the honest failure state and retain device dialer/112 actions.

### FR-03 — One-time GPS capture

Web/PWA:
- Use browser Geolocation API over HTTPS.
- Request permission only in context and explain use.
- Capture latitude, longitude, reported accuracy, timestamp and source.
- Send location to backend through an authenticated endpoint.
- Use maximum-age zero for SOS capture where supported; set an explicit timeout.

Native Android, if the repository already has it:
- Use foreground location permission for one-time SOS capture.
- Do not request background tracking for MVP.

Fallback:
- If permission is denied or GPS times out, set location status `UNAVAILABLE` or `PENDING` as appropriate.
- Do not label a last-known point as current.
- Never block 112 or helper dialer action.

### FR-04 — Reverse geocoding and patient map link

- Use Google Geocoding API only when configured and budget-enabled.
- If reverse geocoding fails, preserve coordinates and label them accurately in the approved fallback message or helper page.
- Build a Google Maps URL from the captured coordinates using URL encoding and a fixed trusted domain.
- Do not use a third-party URL shortener unless separately approved and whitelisted.

### FR-05 — Nearby hospital discovery

- Use Google Places API (New) Nearby Search around the captured coordinates.
- Default search radius: 5,000 metres; configurable.
- Default result count: up to 5; configurable.
- Rank by distance.
- The SMS default is the nearest valid hospital result (one hospital) to limit message length and cost. The protected helper page may show more results.
- Display hospital name, formatted address, and Google Maps link.
- Retrieve hospital phone using Place Details only when the API field and SKU/cost are approved, or use an independently verified Medicare directory.
- Do not guess phone numbers.
- If the nearest result has no phone, either use a DLT-approved no-phone fallback template or select the nearest hospital with a verified/available phone according to the documented product rule. Do not silently substitute a distant result without showing its distance.
- Clearly label source and tell helper to call and confirm emergency availability.
- Google Places discovery does not prove capacity, emergency services, or clinical suitability.

### FR-06 — Ambulance directory

Maintain a Medicare-controlled provider directory with:
- Provider name.
- Phone number (E.164).
- City/service area/pincode or geographic coverage.
- Address/coverage notes.
- Verification status.
- Last verified timestamp.
- Verifier/admin ID.
- Active/disabled status.

Requirements:
- Only active and recently verified contacts can be called verified.
- Filter contacts to patient location/service area.
- If no verified entry exists, use a DLT-approved fallback template that states no verified local ambulance number is available and includes India's emergency number 112 as fixed text.
- Never label a directory record as a dispatched ambulance.

### FR-07 — Automatic SMSAlert send

Requirements:
- Trigger only from the backend emergency event workflow, not directly from frontend/browser.
- Fetch helper recipient from stored emergency profile.
- Compose values from authenticated patient profile, event location, Google services and verified ambulance directory.
- Use the SMSAlert Structured Template integration by default.
- Use the exact API URL and JSON request body generated by SMSAlert for the configured template. OpenHands must inspect the user's current provider config/sample request or request it from the user only if it is not available in the repository/configuration. Never fabricate the generated template payload structure.
- Keep the API key and generated endpoint secret on the server.
- Validate all dynamic values against the DLT-approved variable purpose and format.
- Use only the configured approved template and sender ID.
- Send SMS automatically with no patient Send button.
- Persist the SMS notification record before calling SMSAlert (outbox pattern).
- Store provider response, batch ID, message ID, provider status, request timestamp, recipient (masked where possible), and safe error details.
- Do not persist the raw API key or raw secret-bearing URL in logs.

Acceptance criteria:
- When full data is available and provider is configured, SOS causes an automatic SMSAlert request to the correct helper number.
- No client-side manual Send action exists in the primary flow.
- Provider acceptance is shown as `SMS request accepted / delivery pending`, not `Delivered`.
- Invalid configuration/data produces a visible and audited error; no fake success.

### FR-08 — SMSAlert delivery reports

Preferred method:
- Use the delivery report callback (DLR webhook) if supported by the configured SMSAlert Structured Template integration.
- SMSAlert's standard `push.json` documentation supports optional `reference` and `dlrurl`; use those only if the actual configured endpoint supports them.
- Ask SMSAlert for exact callback payload schema and callback-authentication/signature method. Do not invent webhook field names or assume a signature exists.
- If webhook is unavailable for the configured Structured Template integration, use the provider's documented pull/report API where supported, with bounded polling and rate limits.

Requirements:
- Match reports using provider message ID, batch ID and/or an opaque unique reference.
- Validate provider callback authenticity using the confirmed provider mechanism. If no signature is available, use a high-entropy webhook secret or another provider-approved verification mechanism and document the limitation; do not trust arbitrary public POST requests.
- Process callbacks idempotently; provider may retry callbacks.
- Map provider statuses to Medicare statuses while preserving the raw normalized provider status.
- Never allow a callback to move a final `DELIVERED` notification back to `QUEUED` or `FAILED` unless provider semantics explicitly require correction.
- Audit callbacks without storing secrets or unnecessary patient content.

### FR-09 — FCM additional notification

- Preserve current Firebase Cloud Messaging integration if it exists.
- Send FCM when the helper has a valid registered Medicare device with notifications enabled.
- Do not make FCM registration a requirement for SMSAlert SMS.
- Use minimal lock-screen content with no exact GPS or sensitive medical details.
- Deep-link to an authenticated/short-lived protected event page.
- Record FCM status separately from SMS status.
- FCM accepted is not proof that the helper read the notification.

### FR-10 — Helper emergency page

Show, subject to patient consent and authorization:
- Active/cancelled/closed emergency event state.
- Patient name and callback phone.
- Current/last-known location label, timestamp and accuracy.
- Patient Google Maps link.
- Nearby hospital(s): name, address, phone if available, source and Maps link.
- Verified ambulance provider name, phone, coverage and last verified date.
- India emergency number 112.
- Call patient and open map actions.
- Clear note: Medicare has not dispatched an ambulance.

Protect with helper authentication or a cryptographically random, time-limited, revocable event share token. Hash tokens at rest; never put patient details in a public URL.

### FR-11 — Cancel false alarm

- Patient can cancel an active event.
- Update the event and audit log.
- Revoke/expire share tokens as configured.
- Send a cancellation SMS automatically only if the cancellation template is registered/approved and provider config is enabled.
- Use the same recipient and idempotent outbox pattern.
- Do not erase the original emergency notification audit record.

### FR-12 — Admin ambulance directory

Admin-only actions:
- Create, read, update, deactivate provider.
- Add/verify phone and coverage information.
- Set last verified date and verifier.
- Identify stale/unverified records.
- Audit all changes.

### FR-13 — Emergency history

Patient sees:
- Event date/time and public reference.
- Event state.
- Location state and capture time.
- SMS request state and delivery state.
- FCM state (if configured).
- Cancellation/closure details.

---

# PART B — UX / UI DESIGN SPECIFICATION

## 5. Design principles

1. **SOS first:** One prominent action; no long form or send composer during an emergency.
2. **Automatic communication:** After SOS, Medicare handles SMS creation and submission.
3. **Honest status:** Separate event creation, SMS request acceptance, carrier delivery report, FCM acceptance and helper page opening.
4. **Location transparency:** Always show capture time and reported accuracy.
5. **No false certainty:** No claim that an ambulance was dispatched or a hospital has capacity.
6. **Accessible:** Large touch targets, high contrast, keyboard support, clear screen-reader labels and reduced-motion support.
7. **Privacy-first:** Do not expose exact coordinates in lock-screen push text or public URLs.
8. **Resilience:** Keep 112 and dialer actions available while background work is pending/failed.

## 6. Screens

### 6.1 Emergency Contacts setup

Fields:
- Helper name.
- Helper phone number with country code.
- Relationship (optional).
- Consent checkbox/confirmation.

Readiness indicators:
- Helper contact configured.
- SMS service configured (system status; do not expose API key).
- FCM notifications enabled (optional additional channel).

Actions:
- Save/update helper.
- Remove/deactivate helper.
- Optional test notification available only in a clearly labelled test/admin flow and using a test template/test contact. Do not create a live emergency incident to test.

### 6.2 Emergency home screen

Components:
- Large red SOS button (minimum 56 CSS px height; use existing design system sizing).
- Helper name and masked number.
- Emergency contact configured state.
- Small SMS service status if appropriate (e.g. `Automatic SMS configured` / `SMS service unavailable`).
- Prominent Call 112 action.

Interaction:
- SOS starts event creation and location capture.
- Prevent rapid duplicate activation.
- Show concise cancel/undo affordance for accidental activation, without a long blocking confirmation.

### 6.3 Active SOS screen

Show:
- Emergency event reference.
- `Emergency event created` after backend confirms creation.
- Location state: `Getting location`, `Current location captured`, `Location unavailable`, or `Last known location`.
- Address/coordinates, capture timestamp and accuracy.
- SMS state: `Preparing emergency SMS`, `SMS request accepted — delivery pending`, `SMS delivered`, `SMS delivery failed`, `SMS status unavailable`.
- FCM state separately if enabled.
- Available actions: Call helper, Call 112, view location, view nearby hospitals, view ambulance contact, cancel false alarm.

Do not show `SMS delivered` until the final DLR confirms it.

### 6.4 Helper SMS

The helper receives the registered DLT-approved SMS containing the available approved fields:
- Patient name and phone.
- Patient current address/location and Google Maps link.
- Nearest hospital name, address, phone (when available), and Google Maps link.
- Verified ambulance contact.
- Fixed India emergency instruction to call 112.

The helper should not need to install Medicare or open WhatsApp to receive the SMS.

### 6.5 Helper emergency details page

The SMS can include a protected emergency page link as an additional channel only if the link has been approved/whitelisted in DLT. The helper page supplements the SMS; it does not replace the full SMS requirement when all dynamic fields are available.

### 6.6 Patient emergency history

Table/list fields:
- Event reference.
- Created time.
- Event status.
- Location state.
- SMS delivery state.
- FCM state if applicable.

### 6.7 Admin ambulance directory

Admin-only dashboard:
- Search by city/pincode/service area.
- Add/edit/deactivate provider.
- Verify/re-verify phone.
- Display last verified date and verifier.
- Stale record warning.
- Audit history.

### 6.8 Provider health/settings (admin-only)

Display non-secret operational status:
- SMSAlert configured / missing configuration.
- Structured template configured / missing.
- Approved sender ID configuration state.
- DLT/PE–TM configuration checklist state (manual confirmation field, not auto-assumed).
- Last SMS provider request time.
- Last successful provider acceptance.
- Last DLR received.
- Available credit/balance only if SMSAlert exposes a documented safe API; otherwise do not fake it.
- FCM configured state.

Do not show API keys or secret integration URLs.

---

# PART C — TECHNICAL ARCHITECTURE

## 7. Recommended stack (reuse actual repository)

| Layer | Recommended technology | Responsibility |
|---|---|---|
| Frontend | Existing React/Next.js or current app framework | Patient/helper/admin UI |
| PWA | Existing manifest/service worker if present | Installable app and web push where supported |
| Backend | Existing Node.js API or current backend | Emergency orchestration and provider integration |
| Database | Existing PostgreSQL or current relational database | Event, contact, notification, provider, token and audit data |
| Validation | Existing validation library (e.g. Zod) | Validate API requests and provider payloads |
| Job processing | Existing queue/worker; otherwise transactional outbox and existing background worker | Async SMS, Google lookup, retry, DLR reconciliation |
| SMS | SMSAlert Structured Template API | Automatic SMS to helper |
| Additional push | Firebase Cloud Messaging | Push alert to registered helper Medicare installation |
| Geocoding | Google Geocoding API | Coordinate-to-address resolution |
| Nearby hospitals | Google Places API (New) | Search hospitals and retrieve selected details |
| Maps | Google Maps URLs / approved Google Maps URI | Patient and hospital map links |
| Ambulance data | Existing relational DB | Curated verified local providers |
| Monitoring | Existing stack | Provider outcomes, latency, failure and credit usage signals |

## 8. High-level architecture

```mermaid
flowchart TD
    P[Patient: Medicare Web/PWA] --> UI[Emergency SOS UI]
    UI --> GEO[Device Geolocation]
    UI --> API[Existing Medicare Backend]
    API --> DB[(Existing Database)]
    API --> OUTBOX[Transactional Outbox / Existing Job Queue]
    OUTBOX --> LOC[Location & Enrichment Worker]
    LOC --> GEOCODE[Google Geocoding]
    LOC --> PLACES[Google Places Nearby Search / Place Details]
    LOC --> AMB[(Verified Ambulance Directory)]
    OUTBOX --> SMS[SMSAlert Structured Template Adapter]
    SMS --> HELPER[Helper's Mobile Phone: SMS]
    SMS --> DLR[SMSAlert DLR Webhook or Pull Report]
    DLR --> API
    OUTBOX --> FCM[Firebase Cloud Messaging - Optional]
    FCM --> APP[Helper Registered Medicare App/PWA]
    APP --> DETAIL[Protected Emergency Details Page]
    HELPER --> DETAIL
    DETAIL --> MAPS[Google Maps URLs]
    API --> AUDIT[(Audit Logs)]
```

### 8.1 Architecture rules

- Frontend gets one-time GPS after SOS and submits coordinates/accuracy/timestamp to backend.
- Backend creates event and notification outbox records transactionally.
- A worker performs Google lookup, ambulance matching, SMSAlert send and FCM send without blocking initial event creation.
- SMSAlert credentials and generated integration URL remain server-side.
- The SMS body is composed only from trusted profile/event/provider data and exact approved template wording.
- Google lookups run in parallel where possible.
- Store provider request result immediately, then wait for DLR for final status.
- DLR is an external callback and must be validated/idempotent.
- The helper page authorizes patient event access; no public event ID may grant unrestricted data access.
- SMSAlert failure must not mark the emergency event itself as failed. The event remains visible, with Call 112/helper actions.

## 9. SOS sequence diagram

```mermaid
sequenceDiagram
    actor Patient
    participant UI as Medicare Frontend
    participant API as Medicare Backend
    participant DB as Database
    participant Worker as Emergency Worker
    participant Google as Google Maps APIs
    participant Ambulance as Ambulance Directory
    participant SMS as SMSAlert
    participant FCM as Firebase FCM
    actor Helper

    Patient->>UI: Press SOS once
    UI->>UI: Start one-time GPS capture
    UI->>API: POST /emergency/events + idempotency key
    API->>DB: Transaction: create event + outbox
    DB-->>API: Event committed
    API-->>UI: Event created
    API->>Worker: Outbox job available
    Worker->>FCM: Send push if helper device registered
    Worker->>Google: Reverse geocode + nearby hospital search
    Worker->>Ambulance: Find active verified local provider
    Google-->>Worker: Location and hospital details
    Ambulance-->>Worker: Verified contact or unavailable
    Worker->>SMS: Send approved structured template to helper number
    SMS-->>Worker: Provider accepted/rejected + batch/message refs
    Worker->>DB: Store SMS provider state
    SMS->>API: DLR webhook or report reconciliation
    API->>DB: Update final delivery state
    SMS-->>Helper: Emergency SMS
    Helper->>UI: Open protected details page/map/call action
```

### 9.1 GPS and event creation order

Do not make durable event creation depend on GPS success. Preferred implementation:

1. Create event with `LOCATION_PENDING` and idempotency key.
2. Capture location in browser/native client.
3. Attach location through a separate authenticated event-location endpoint.
4. Trigger enrichment and SMS job when location arrives, or trigger the approved location-unavailable fallback after timeout.
5. Keep `Call 112` available from the first screen.

If current frontend already captures location before creating the event, preserve that pattern only if it does not materially delay event creation or prevent SOS when GPS fails.

---

## 10. SMSAlert provider integration

### 10.1 Integration mode

**Default: SMSAlert Structured Template integration.**

SMSAlert's Structured Template guide documents this workflow:

1. Create the structured template.
2. Select the sender ID.
3. Add variables and message content.
4. Click the Integration URL control.
5. Select/create API key.
6. Copy the generated API URL and JSON request body.
7. Replace the sample mobile number and variable values in Postman.
8. Send a test and inspect the provider response.

The coding agent must use the exact generated API URL and JSON request body from the user's account. The provider's generated body is the authoritative contract for the configured Structured Template.

### 10.2 Standard REST endpoint (only if confirmed for this account)

SMSAlert's standard REST documentation lists:

```text
POST https://www.smsalert.co.in/api/push.json
Content-Type: application/x-www-form-urlencoded
```

Documented fields:

| Field | Required | Purpose |
|---|---|---|
| `apikey` | Yes | SMSAlert API key |
| `sender` | Yes | Approved sender/header |
| `mobileno` | Yes | Helper phone number |
| `text` | Yes | Exact approved DLT message content |
| `reference` | No | Medicare notification/event reference |
| `dlrurl` | No | Delivery report callback URL |

Do not call this standard endpoint with a Structured Template payload unless SMSAlert confirms this is the correct integration mode. Do not bypass structured template IDs/variables or DLT approval.

### 10.3 Provider adapter interface

Create an adapter behind the current backend's provider pattern. Example logical contract (adapt naming/style to the repository):

```ts
export type SmsAlertTemplateValues = {
  patient_name: string;
  patient_phone: string;
  patient_location: string;
  patient_map_url: string;
  hospital_name: string;
  hospital_address: string;
  hospital_phone: string;
  hospital_map_url: string;
  ambulance_phone: string;
};

export type SmsAlertSendResult = {
  accepted: boolean;
  providerBatchId?: string;
  providerMessageId?: string;
  providerStatus?: string;
  providerReference?: string;
  safeDescription?: string;
};

export interface SmsAlertProvider {
  sendEmergencyTemplate(args: {
    recipientE164: string;
    templateKey: string;
    values: Record<string, string>;
    notificationReference: string;
  }): Promise<SmsAlertSendResult>;
}
```

This is an internal Medicare interface, not SMSAlert's payload schema. The adapter maps the internal values to the exact generated Structured Template API request body.

### 10.4 Provider request requirements

- HTTPS only.
- Fixed configured URL; no user-controlled provider URL.
- API key only in server-side secret/configuration.
- Request timeout and bounded retry policy.
- Validate recipient number server-side.
- Validate every template value against approved DLT type/whitelist rules.
- Use the exact registered template and sender.
- Set `reference` to a non-sensitive unique notification reference if supported.
- Do not include full patient location, helper numbers, API keys, or message body in ordinary logs.
- Store raw provider response only after sanitizing/redacting sensitive fields; preserve identifiers and normalized state.
- Treat network timeout as `UNKNOWN` until reconciled; provider may have accepted the request even if Medicare timed out.

### 10.5 Provider response semantics

The provider may return a success/accepted response and a status such as `AWAITED-DLR`. This means accepted/scheduled for delivery, not handset delivery.

Persist at least:
- Provider name `SMSALERT`.
- Provider batch ID if returned.
- Provider message ID if returned.
- Provider reference.
- Initial provider status.
- HTTP/provider error code.
- Request time and latency.
- Attempt count.
- Safe error description.

### 10.6 DLR integration

Preferred: configure a DLR webhook supported by the actual Structured Template endpoint. Verify the exact mechanism with SMSAlert.

Fallback: if supported by the chosen endpoint, use the documented standard report endpoint:

```text
POST https://www.smsalert.co.in/api/pull.json
```

with API key and batch ID in the provider-documented request format. Poll at a bounded interval only when DLR callback is unavailable; do not poll indefinitely or at a high frequency.

The provider's standard send API documents optional `reference` and `dlrurl` parameters. Their use must be confirmed for the actual integration mode.

### 10.7 DLR status mapping

Preserve original provider status and map to Medicare status:

| SMSAlert status (examples) | Medicare status | UI text |
|---|---|---|
| Accepted / scheduled / `AWAITED-DLR` | `PROVIDER_ACCEPTED` | SMS request accepted; delivery pending |
| `DELIVRD` | `DELIVERED` | SMS delivered (provider reported) |
| `ABSENT-SUB` | `FAILED_TEMPORARY` or `DELIVERY_DELAYED` | Recipient unavailable/out of coverage |
| `DEFERRED`, `CONGESTION` | `DELIVERY_DELAYED` | Delivery delayed by network/provider |
| `INVALID-SUB` | `FAILED_PERMANENT` | Invalid recipient number |
| DLT/header/template rejection | `FAILED_CONFIGURATION` | SMS configuration/template rejected |
| Provider timeout with unknown acceptance | `UNKNOWN` | SMS status unknown; reconciliation pending |
| Other/unmapped status | `UNKNOWN` | SMS status unavailable; support investigation required |

Provider status codes can vary. Map only documented/observed values and retain raw status for diagnosis. A DLR is provider/carrier evidence of handset delivery; it is not proof that the helper read or understood the message.

---

## 11. Google Maps Platform integration

### 11.1 APIs

Use:
1. Google Geocoding API for reverse geocoding.
2. Google Places API (New) Nearby Search for hospitals.
3. Google Places API (New) Place Details for selected phone details, only when budget/SKU and terms are approved.
4. Google Maps URLs for patient and hospital links.

### 11.2 Nearby search defaults

- Included place type: `hospital`.
- Radius: 5,000 metres initially, configurable.
- Max results: 5 initially, configurable.
- Sort: distance.
- SMS includes one nearest usable hospital by default to control length/credits.
- Helper page may list more hospitals.
- Request explicit fields only; never use wildcard `*` in production.
- Track Google API usage and budget. Phone fields may trigger higher pricing than basic place identity/location fields.

### 11.3 Hospital phone rules

- Use `nationalPhoneNumber` / `internationalPhoneNumber` only if the enabled API field/SKU is approved and returned.
- Otherwise look up a Medicare-administered verified hospital contact directory if one exists.
- Never scrape or fabricate numbers.
- If number is missing, select the appropriate DLT-approved fallback template or display `Phone unavailable` on the helper page. Do not pass a text phrase to a variable tagged as a phone number.

### 11.4 Map URL generation

Patient map:

```text
https://www.google.com/maps?q={latitude},{longitude}
```

Hospital map/search or directions link must use Google Maps URLs with properly URL-encoded destination name/address or a trusted Google Maps URI returned by the API.

Do not use non-Google map data/services.

---

## 12. Firebase Cloud Messaging (additional channel)

- Preserve an existing FCM implementation where present.
- Helper registration is not required for SMS.
- When helper's Medicare device registration exists and notifications are enabled, send a minimal FCM alert in parallel.
- Do not put precise coordinates, full patient phone, or medical details in lock-screen notification payload.
- Deep-link to protected event details.
- Track FCM separately from SMSAlert.
- Accepted FCM request does not prove that helper saw the notification.

---

# PART D — DATABASE AND API DESIGN

## 13. Logical database model

Align all names/types with existing migration conventions. Do not create duplicate tables if equivalent models already exist.

### 13.1 `emergency_contacts`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `user_id` | UUID | Patient owner |
| `helper_name` | VARCHAR | Required |
| `helper_phone_e164` | VARCHAR | Required SMS recipient |
| `relationship` | VARCHAR nullable | Optional |
| `consent_confirmed` | BOOLEAN | Must be true |
| `consent_confirmed_at` | TIMESTAMPTZ nullable | Consent timestamp |
| `is_active` | BOOLEAN | Default true |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

Remove/deprecate WhatsApp-specific fields from this feature if no other feature uses them. Do not drop existing data without migration review.

### 13.2 `emergency_events`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Internal primary key |
| `public_id` | VARCHAR unique | Random/non-sequential public reference |
| `user_id` | UUID | Patient |
| `emergency_contact_id` | UUID nullable | Snapshot relationship |
| `status` | VARCHAR | `CREATED`, `LOCATION_PENDING`, `ACTIVE`, `CANCELLED`, `CLOSED` |
| `location_status` | VARCHAR | `PENDING`, `CAPTURED`, `UNAVAILABLE`, `MANUAL` |
| `latitude` | DECIMAL(10,7) nullable | Restrict access |
| `longitude` | DECIMAL(10,7) nullable | Restrict access |
| `accuracy_meters` | DECIMAL(10,2) nullable | Device-reported |
| `location_captured_at` | TIMESTAMPTZ nullable | Capture time |
| `location_source` | VARCHAR nullable | Browser/native/manual |
| `formatted_address` | TEXT nullable | Google Geocoding result or labelled manual value |
| `google_maps_url` | TEXT nullable | Patient map link |
| `nearest_hospital_place_id` | VARCHAR nullable | Google place reference, if allowed |
| `nearest_hospital_name` | TEXT nullable | Event snapshot where appropriate |
| `nearest_hospital_address` | TEXT nullable | Event snapshot where appropriate |
| `nearest_hospital_phone` | VARCHAR nullable | Only returned/verified |
| `nearest_hospital_maps_url` | TEXT nullable | Google link |
| `ambulance_service_id` | UUID nullable | Verified directory record |
| `ambulance_phone_snapshot` | VARCHAR nullable | Contact snapshot for this event, access restricted |
| `cancelled_at` | TIMESTAMPTZ nullable | |
| `closed_at` | TIMESTAMPTZ nullable | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

If storage/caching of Google Places fields is restricted by current Google terms, retain only permitted values/identifiers and fetch/display data in compliance with the applicable policy. Do not persist fields merely because the example schema lists them.

### 13.3 `emergency_notifications`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID | Event relation |
| `recipient_user_id` | UUID nullable | Helper Medicare account if known |
| `recipient_phone_masked` | VARCHAR nullable | Masked display/audit value |
| `recipient_phone_hash` | VARCHAR nullable | Optional lookup/dedup key; not reversible |
| `channel` | VARCHAR | `SMS`, `FCM` |
| `provider_name` | VARCHAR | `SMSALERT`, `FCM` |
| `template_key` | VARCHAR nullable | Approved provider template mapping |
| `provider_message_id` | VARCHAR nullable | Provider message ID |
| `provider_batch_id` | VARCHAR nullable | Provider batch ID |
| `provider_reference` | VARCHAR nullable | Non-sensitive unique reference |
| `provider_status` | VARCHAR nullable | Original normalized provider state |
| `status` | VARCHAR | Medicare notification state |
| `deduplication_key` | VARCHAR unique | Prevent duplicate sends |
| `attempt_count` | INTEGER | Default 0 |
| `last_attempt_at` | TIMESTAMPTZ nullable | |
| `accepted_at` | TIMESTAMPTZ nullable | Provider acceptance time |
| `delivered_at` | TIMESTAMPTZ nullable | DLR time |
| `failed_at` | TIMESTAMPTZ nullable | |
| `error_code` | VARCHAR nullable | Normalized code |
| `error_message_safe` | TEXT nullable | Sanitized, no secrets |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 13.4 `ambulance_services`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `name` | VARCHAR | Required |
| `phone_e164` | VARCHAR | Required |
| `city` | VARCHAR | Required for location matching |
| `service_area` | JSONB/relation | Pincodes, cities or approved geography model |
| `address` | TEXT nullable | Optional |
| `latitude` | DECIMAL(10,7) nullable | Optional |
| `longitude` | DECIMAL(10,7) nullable | Optional |
| `verification_status` | VARCHAR | `UNVERIFIED`, `VERIFIED`, `STALE`, `DISABLED` |
| `last_verified_at` | TIMESTAMPTZ nullable | Required for verified display |
| `verified_by_user_id` | UUID nullable | Admin |
| `is_active` | BOOLEAN | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 13.5 `emergency_share_tokens`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID | Event relation |
| `token_hash` | TEXT unique | Hash of secure random token |
| `expires_at` | TIMESTAMPTZ | Configurable TTL, e.g. 4 hours initially |
| `revoked_at` | TIMESTAMPTZ nullable | |
| `created_at` | TIMESTAMPTZ | |

### 13.6 `emergency_audit_logs`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID nullable | Event relation |
| `actor_user_id` | UUID nullable | Patient/helper/admin/service |
| `action` | VARCHAR | `SOS_CREATED`, `LOCATION_ATTACHED`, `SMS_QUEUED`, `SMS_PROVIDER_ACCEPTED`, `SMS_DELIVERED`, `SMS_FAILED`, `FCM_SENT`, `EVENT_OPENED`, `CANCELLED`, etc. |
| `metadata_safe` | JSONB | No secrets, raw token, or unnecessary precise coordinates |
| `created_at` | TIMESTAMPTZ | |

### 13.7 Outbox / job records

Reuse the current queue/outbox if available. Otherwise add a minimal transactional outbox table with:
- Unique job key.
- Event ID.
- Job type (`ENRICH_EMERGENCY`, `SEND_SMS`, `SEND_FCM`, `RECONCILE_DLR`, `SEND_CANCELLATION_SMS`).
- Payload reference (not sensitive full message content if avoidable).
- State (`PENDING`, `PROCESSING`, `COMPLETED`, `RETRY_PENDING`, `FAILED`).
- Attempt count, next attempt time, last error safe, timestamps.

Create outbox row in the same transaction as event/notification creation so jobs cannot be lost between database commit and queue publication.

### 13.8 Indexes and constraints

- `emergency_events(user_id, created_at DESC)`.
- `emergency_events(status, created_at)`.
- `emergency_notifications(event_id, channel, status)`.
- Unique `emergency_notifications(deduplication_key)`.
- Unique provider message ID where non-null and provider scope permits.
- Index `ambulance_services(city, is_active, verification_status)`.
- Index `emergency_share_tokens(token_hash, expires_at)`.
- Index outbox `(state, next_attempt_at)`.
- Latitude check `-90..90`; longitude `-180..180`; accuracy positive.
- Normalize phone fields server-side.
- Ensure one active emergency event per patient unless existing product supports otherwise.

### 13.9 Retention

Define retention with privacy/legal review. Keep precise GPS and helper phone details only as long as operationally necessary for emergency handling and approved audit purposes. Expire/revoke share tokens after closure/TTL. Never retain API keys in database logs.

---

## 14. Backend API contracts

Use existing API prefix/version conventions. Suggested routes are examples and must be aligned with the repository.

### 14.1 Emergency profile

`GET /api/v1/emergency/profile`

Returns patient's active helper profile and readiness indicators. Never returns provider credentials or FCM raw tokens.

`PUT /api/v1/emergency/profile`

Example request:

```json
{
  "helperName": "Emergency Helper",
  "helperPhone": "+919876543210",
  "relationship": "Family",
  "consentConfirmed": true
}
```

### 14.2 Activate SOS

`POST /api/v1/emergency/events`

Headers:

```text
Authorization: Bearer <session>
Idempotency-Key: <client-generated-uuid>
```

Example request (location may be omitted while pending):

```json
{
  "location": {
    "latitude": 18.5204,
    "longitude": 73.8567,
    "accuracyMeters": 25,
    "capturedAt": "2026-12-14T00:30:00.000Z",
    "source": "browser-geolocation"
  }
}
```

Example response:

```json
{
  "eventId": "evt_random_public_id",
  "status": "LOCATION_PENDING",
  "locationStatus": "PENDING",
  "createdAt": "2026-12-14T00:30:01.000Z",
  "message": "Emergency event created. Location and notifications are being processed."
}
```

### 14.3 Attach location

`PATCH /api/v1/emergency/events/:eventId/location`

- Patient ownership required.
- Validate coordinate bounds, accuracy, source and timestamp.
- Reject stale or malformed current-location claims; allow a labelled manual/last-known state where designed.
- Enqueue enrichment exactly once when a valid location is attached.

### 14.4 Get emergency event

`GET /api/v1/emergency/events/:eventId`

- Patient can access own event.
- Helper can access only through authorized login or valid share token.
- Admin access role-controlled and audited.
- Return accurate event/location/SMS/FCM statuses.

### 14.5 Cancel event

`POST /api/v1/emergency/events/:eventId/cancel`

Example:

```json
{
  "reason": "False alarm"
}
```

Queue cancellation SMS only when an approved cancellation template exists and feature flag is enabled.

### 14.6 Nearby hospitals

`GET /api/v1/emergency/events/:eventId/hospitals`

Return permitted Google Places fields and appropriate source labels. Do not fabricate data when provider fails.

### 14.7 Ambulance contacts

`GET /api/v1/emergency/ambulances?eventId=:eventId`

Return active, recently verified service-area matches only.

### 14.8 Share token

`POST /api/v1/emergency/events/:eventId/share-token`

- Patient or authorized backend role only.
- Cryptographically secure random token.
- Store hash only.
- Return raw token once.
- Expiration and revocation enforced.

### 14.9 SMSAlert DLR webhook

Suggested route:

`POST /api/webhooks/smsalert/dlr`

The actual payload contract and provider verification mechanism must be obtained from SMSAlert for the chosen integration mode. Do not invent field names. Validate callback, locate notification by provider ID/reference, apply idempotent state transition, and return the provider-required acknowledgement response.

### 14.10 Error response

Use stable machine-readable errors, for example:

```json
{
  "error": {
    "code": "SMS_PROVIDER_UNAVAILABLE",
    "message": "The emergency event is saved, but SMS notification could not be confirmed. Use the call options while Medicare retries or checks the provider status.",
    "requestId": "req_random_reference"
  }
}
```

Never return API credentials, provider secret URLs, stack traces, SQL details, or internal exception strings.

---

# PART E — SECURITY, PRIVACY AND FAILURE HANDLING

## 15. Security requirements

- Reuse existing authentication and authorization middleware.
- Enforce patient ownership on every patient/event/profile endpoint.
- Enforce helper authorization through verified relationship/account mapping or secure expiring token.
- Hash share tokens at rest and compare safely.
- Keep SMSAlert key and generated integration URL server-side only.
- HTTPS for all production endpoints.
- Validate all client and provider payloads with existing validation library.
- Normalize helper/patient/hospital/ambulance phone numbers server-side.
- Rate-limit SOS, test-SMS, token creation and DLR endpoints.
- Use idempotency for event creation, SMS jobs and DLR processing.
- Keep public identifiers random and non-sequential.
- Do not log exact GPS, full phone numbers, SMS body or secrets in standard logs.
- Mask phone numbers in admin screens/logs except when an authorized action requires the full number.
- Use `Cache-Control: no-store` for sensitive emergency details.
- Set emergency page `noindex`/`nofollow`.
- Apply CSRF/origin protections as appropriate for the existing authentication model.
- Protect admin ambulance-directory changes with role checks and audit records.
- Do not accept a client-supplied patient/user ID as authoritative.

## 16. Consent and data minimization

- Patient confirms helper consent during setup.
- Explain that exact location and callback information may be sent to that helper after SOS.
- Capture patient consent for sharing current location during an SOS event.
- Do not include medical history or diagnosis in the SMS unless a separately reviewed feature requires it.
- Send the minimum information needed to support emergency contact.
- Keep SMS content and helper recipient restricted to the event's authorized helper.
- Provide a way for the patient to remove/change helper.
- Retention periods require review; do not keep exact GPS forever by default.

## 17. Failure handling matrix

| Failure | Expected behaviour | Never do |
|---|---|---|
| GPS permission denied | Save event; run approved location-unavailable fallback; show manual/dialer actions | Pretend a location was captured |
| GPS timeout | Save event; use approved fallback, retry location only when safe | Block Call 112 |
| Poor accuracy | Label approximate; include timestamp/accuracy on protected page or approved template | Call it exact |
| Internet unavailable before event save | Show that online event/SMS could not be confirmed; expose phone dialer/112 | Claim event was saved or SMS sent |
| Internet lost after event commit | Preserve outbox; retry safely; show event saved and notification pending/unknown | Create duplicate SMS blindly |
| Backend unavailable | Honest error and native dialer/112 actions | Fake success |
| Google Geocoding fails | Use labelled coordinates + Google Maps URL if valid | Invent address |
| Google Places timeout/quota | Use approved fallback template and verified ambulance directory; show lookup failure | Delay the first alert indefinitely |
| Hospital phone missing | Use DLT-approved no-phone variant or protected page; no guessing | Put non-phone text in a phone-tagged variable |
| No nearby hospital | Use approved no-hospital fallback and still send available patient/location/ambulance data | Invent a hospital |
| No verified ambulance contact | Use approved no-ambulance fallback; fixed 112 instruction | Invent or mark unverified number as verified |
| SMSAlert missing key | Record configuration failure; keep event/FCM/call actions | Expose key or fake accepted status |
| SMSAlert HTTP 401 | Mark provider authentication/configuration failure | Retry indefinitely |
| SMSAlert HTTP 402 | Mark insufficient credits/plan limit | Keep sending repeatedly |
| SMSAlert HTTP 429 | Respect rate limit and bounded retry/backoff | Tight retry loop |
| SMSAlert HTTP 5xx/timeout | Mark `UNKNOWN` where acceptance is ambiguous; reconcile before resend | Blindly duplicate paid SMS |
| DLT header/template/chain rejection | Mark configuration failure; alert admin | Alter approved text dynamically to bypass DLT |
| DLR webhook invalid/replayed | Reject/ignore invalid or duplicate callback and audit safely | Trust arbitrary callback body |
| SMS delivery pending | Show pending | Display delivered |
| SMS delivered | Show provider-reported delivery | Claim helper read the SMS |
| FCM unavailable | SMS continues; FCM channel marked unavailable | Block SMS |
| Accidental SOS | Cancel; record event and send cancellation SMS if approved | Delete event silently |
| Stale ambulance record | Hide from verified list or label stale | Display as verified |
| Share link expired | Require helper authentication/new authorized link | Keep expired link accessible |

## 18. Notification status model

Suggested notification statuses:

- `QUEUED`: Medicare has created a notification job.
- `PROCESSING`: A worker is preparing/submitting the request.
- `PROVIDER_ACCEPTED`: SMSAlert accepted/scheduled the SMS; delivery pending.
- `DELIVERED`: SMSAlert DLR reported delivery to handset.
- `DELIVERY_DELAYED`: Provider/carrier reports delay/congestion/unavailable recipient.
- `FAILED_TEMPORARY`: Temporary failure; retry only when safe.
- `FAILED_PERMANENT`: Invalid number or permanent provider failure.
- `FAILED_CONFIGURATION`: Invalid key, DLT mismatch, sender/template/chain configuration.
- `UNKNOWN`: Request outcome cannot be determined; reconciliation required before retry.
- `RETRY_PENDING`: Safe bounded retry scheduled.
- `CANCELLED`: Notification job cancelled before provider submission.

Keep event status separate from location and notification states. SMS failure must not mark the medical emergency event itself as failed.

---

# PART F — IMPLEMENTATION PHASES

## 19. Phase overview

| Phase | Name | Deliverable | Exit criteria |
|---|---|---|---|
| 0 | Repository and provider audit | Confirm actual codebase, SMSAlert setup, DLT/template integration contract | No invented provider payload; exact integration contract recorded |
| 1 | Emergency profile and helper | Patient/helper configuration and consent | Helper stored/validated securely |
| 2 | SOS event and GPS | Durable event, idempotency, location capture/fallback | SOS event works with and without GPS |
| 3 | Google Maps and hospital intelligence | Reverse geocoding, nearest hospital, details and map links | Correct source/phone/fallback handling; quotas configured |
| 4 | Verified ambulance directory | Admin CRUD, service-area lookup, verification lifecycle | Only current verified numbers shown as verified |
| 5 | SMSAlert Structured Template provider | Backend adapter, secret configuration, auto SMS | Real test SMS sent to test number using approved template |
| 6 | DLR and notification tracking | Webhook or report pull, status reconciliation | Provider acceptance and handset delivery are separated accurately |
| 7 | FCM additional channel and helper page | Push plus protected event details | SMS works without FCM; FCM works independently |
| 8 | Cancellation, failures, security and release | False-alarm SMS, tests, monitoring, privacy review | Release checklist passes |

## 20. Phase details

### Phase 0 — Repository and provider audit

Tasks:
- Inspect repository structure, scripts, framework and deployment.
- Confirm current authentication, patient profile fields, helper/contact models and roles.
- Confirm current database and migration system.
- Confirm current Google Maps keys, APIs, restrictions and usage controls.
- Confirm current FCM setup and worker/queue system.
- Check `.env` and `.env.example` without printing secrets.
- Confirm SMSAlert API key is available as a server-side environment secret; if missing, add a placeholder only.
- Obtain/inspect exact SMSAlert Structured Template Integration URL and generated JSON request body, or locate them in protected project configuration if already stored.
- Confirm sender ID, approved DLT content template, PE ID, PE–TM chain, template approval, tagged variables, URL/callback-number whitelist and DLR callback/report support.
- Confirm whether the currently configured SMSAlert template is approved for nine variables. Do not assume dashboard structured-template creation equals DLT approval.
- Write a short audit note listing known items, missing credentials/configuration and exact file placement.

Deliverables:
- Repository audit.
- Provider contract note with secrets redacted.
- Required environment variable checklist.
- Database migration plan.
- Implementation task list.

### Phase 1 — Emergency profile and helper

Tasks:
- Reuse existing user/profile contact model where practical.
- Add helper name, helper phone, relationship and consent fields if missing.
- Validate/normalize E.164.
- Add profile GET/PUT APIs.
- Add UI to create/update/remove helper.
- Add SMS/FCM readiness indicator without exposing credentials.
- Write unit/integration tests.

Definition of done:
- Patient can manage their own helper.
- Unauthorized users cannot read/edit another patient's contact.
- No helper is activated without consent.

### Phase 2 — SOS event and GPS

Tasks:
- Build/update Emergency screen with accessible SOS control.
- Create event API using idempotency.
- Create event + outbox transactionally.
- Implement one-time GPS capture and typed error mapping.
- Attach location with accuracy and timestamp.
- Add location-unavailable fallback state.
- Add Call Helper and Call 112 dialer actions.
- Add cancellation action.

Definition of done:
- Event created exactly once for one SOS activation.
- Event can be created if location is denied/times out.
- Call actions are accessible without successful GPS/provider lookup.

### Phase 3 — Google Maps and hospital intelligence

Tasks:
- Configure restricted Google server key.
- Implement reverse geocoding.
- Implement Places API (New) Nearby Search with field masks.
- Retrieve Place Details/phone only when approved and budgeted.
- Select nearest suitable result for SMS according to the product rule.
- Build Google Maps patient/hospital URLs.
- Add API timeout, rate limit, quota, feature flags and safe fallback.
- Ensure data retention/caching complies with Google Maps Platform terms.

Definition of done:
- Patient location is resolved or accurately represented as coordinates/unavailable.
- Nearby hospital result uses current coordinates and true returned fields.
- Hospital phone is never guessed.
- Google failure does not block the event, FCM, or emergency calling.

### Phase 4 — Verified ambulance directory

Tasks:
- Add/reuse ambulance database model.
- Build admin CRUD UI and API.
- Store verification state, verifier and last verified timestamp.
- Implement service-area matching.
- Hide stale/unverified contact from verified results.
- Add audit logs and tests.

Definition of done:
- Patient/helper receives only eligible verified ambulance numbers.
- No available number produces approved fallback and fixed 112 instruction.

### Phase 5 — SMSAlert Structured Template provider

Tasks:
- Create `smsalert.provider.ts` (or repository-equivalent).
- Add environment configuration and startup validation.
- Use the exact Structured Template Integration URL and JSON request body generated from SMSAlert dashboard.
- Map the nine Medicare values into the correct provider variables.
- Add template variants for missing data only after DLT approval.
- Use helper phone as recipient; patient phone is message content.
- Add HTTPS timeout and safe provider error handling.
- Persist notification/outbox before provider call.
- Store batch/message ID, provider reference and initial status.
- Add safe logs with secret/body redaction.
- Add provider adapter unit tests using mocked HTTP; do not use mocks to claim real integration success.
- Add a controlled real test flow behind admin/test mode using an authorized test recipient.

Definition of done:
- A real test SOS causes one SMSAlert request to the correct test helper number.
- SMS body values are dynamically sourced from Medicare data.
- Patient does not press Send.
- No key or generated secret endpoint appears in frontend bundle/logs.
- API acceptance is not shown as delivery.

### Phase 6 — DLR and notification tracking

Tasks:
- Confirm DLR method for the Structured Template integration with SMSAlert.
- Implement callback endpoint or provider-supported report polling.
- Validate callback authenticity per provider contract.
- Add idempotent status mapping and correlation by provider identifiers/reference.
- Add bounded reconciliation when status is pending/unknown.
- Add status UI and admin troubleshooting.

Definition of done:
- Test SMS DLR updates the exact notification record.
- Replayed callback does not duplicate events or regress state.
- Provider accepted and handset delivered remain separate.

### Phase 7 — FCM and helper emergency details page

Tasks:
- Reuse existing FCM if present; otherwise implement only if within current scope and environment supports it.
- Register helper device securely.
- Send minimal push in parallel with SMS.
- Implement deep-link to protected helper emergency page.
- Render patient location, hospital info and verified ambulance details.
- Add expiring/revocable token support if anonymous helper access is required.

Definition of done:
- Helper receives SMS without Medicare app installed.
- Registered helper may additionally receive FCM.
- Protected page rejects unauthorized/expired/revoked access.

### Phase 8 — Cancellation, testing, security and release

Tasks:
- Add DLT-approved cancellation template and send cancellation only if approved/enabled.
- Run all unit/integration/e2e/failure tests.
- Review consent, data retention, authorization, IDOR, token leakage, replay and rate limits.
- Configure monitoring and cost/credit alerts.
- Verify Google and SMS provider quota/credit controls.
- Conduct a supervised test with test accounts and test numbers.
- Document operator runbook and provider support escalation.

Definition of done:
- Tests pass and actual provider integration is demonstrated with authorized test numbers.
- No real emergency service is contacted during tests.
- Every user-visible status is accurate.

---

# PART G — TESTING STRATEGY

## 21. Unit tests

- Phone normalization and validation.
- Consent validation.
- Location coordinate validation.
- Location accuracy classification.
- Google Maps URL generation.
- Google Places hospital selection and sorting.
- Hospital phone missing-data handling.
- Ambulance service-area matching and verification freshness.
- SMS body/template variable mapping.
- DLT variable-type validation.
- SMS template selection based on data availability.
- SMS segment estimate if implemented.
- Event state transitions.
- Notification idempotency key generation.
- Provider status mapping.
- DLR callback validation and idempotency.
- Share token generation/hash/expiry/revocation.

## 22. Integration tests

- Create/update emergency contact.
- Reject missing helper consent.
- Activate SOS with GPS.
- Activate SOS without GPS.
- Attach location after event creation.
- Duplicate idempotency key does not create duplicate SMS jobs.
- Google Geocoding success/failure/timeout.
- Google Places success/quota/invalid key/timeout/no hospital.
- Place Details returns phone / omits phone / higher SKU disabled.
- Ambulance directory returns verified / stale / no record.
- SMSAlert valid test response.
- SMSAlert authentication failure (401).
- SMSAlert insufficient credit/plan response (402).
- SMSAlert rate limited (429).
- SMSAlert provider timeout with ambiguous acceptance.
- SMSAlert DLT/template rejection.
- SMSAlert DLR delivered/failed/pending/replayed/invalid callback.
- FCM accepted/failure/no helper device.
- Emergency cancellation triggers approved cancellation template.
- Helper share link authorized/expired/revoked.

## 23. End-to-end scenarios

Use dedicated Medicare test accounts, a controlled helper test number and SMSAlert test/approved route:

1. Patient configures helper and consent.
2. Confirm SMSAlert server configuration is present without showing secrets.
3. Helper number is saved and normalized.
4. Patient presses test SOS in a controlled test environment.
5. Event is created in database.
6. GPS is captured and attached.
7. Google geocoding resolves address.
8. Google Places identifies nearest hospital and returns permitted details.
9. Verified ambulance contact is found.
10. Backend generates the approved SMS variables.
11. SMSAlert receives the structured template request.
12. Helper receives SMS.
13. DLR updates notification status.
14. Helper can open patient/hospital Google Maps links and call contacts.
15. If helper has a registered app, FCM may also arrive.
16. Patient cancels test event; approved cancellation notification is processed.

## 24. Failure scenarios

- Location permission denied.
- GPS timeout.
- No network before event commit.
- No network after event commit.
- Backend unavailable.
- Google API quota exhausted.
- Google Places returns no phone.
- No verified hospital phone.
- No ambulance record.
- SMSAlert API key invalid.
- SMSAlert no credits.
- DLT template not approved / mismatched body.
- Sender ID wrong.
- PE–TM chain not linked.
- URL/callback number not whitelisted.
- Provider request accepted but DLR pending.
- DLR never arrives.
- DLR callback replayed/forged.
- SMS delivery failure.
- Duplicate SOS taps.
- Cancellation after SMS accepted.
- Share token expired.
- FCM not available.

---

# PART H — CONFIGURATION AND OPERATIONS

## 25. Environment variables

Use the existing configuration loader and schema. The names below are proposed; align with repository conventions.

```env
# Emergency feature
EMERGENCY_FEATURE_ENABLED=true
EMERGENCY_DEFAULT_HOSPITAL_RADIUS_METERS=5000
EMERGENCY_MAX_HOSPITAL_RESULTS=5
EMERGENCY_SMS_MAX_HOSPITALS=1
EMERGENCY_ENRICHMENT_DEADLINE_MS=8000
EMERGENCY_LOCATION_ACCURACY_WARNING_METERS=500
EMERGENCY_SHARE_TOKEN_TTL_MINUTES=240

# SMSAlert
SMSALERT_ENABLED=true
SMSALERT_MODE=structured_template
SMSALERT_API_KEY=                    # Secret; set only in local/deployment secret store
SMSALERT_STRUCTURED_TEMPLATE_URL=    # Secret if generated URL contains credentials
SMSALERT_SENDER_ID=                  # Approved sender/header
SMSALERT_TEMPLATE_FULL_KEY=          # Internal key/name for approved full template
SMSALERT_TEMPLATE_FALLBACK_KEY=      # Internal key/name for approved fallback template
SMSALERT_TEMPLATE_CANCEL_KEY=        # Optional approved cancellation template
SMSALERT_DLR_WEBHOOK_URL=            # Public HTTPS callback URL, if supported
SMSALERT_DLR_WEBHOOK_SECRET=         # Only if supported/confirmed by provider
SMSALERT_DLR_MODE=webhook             # webhook | pull | disabled
SMSALERT_TIMEOUT_MS=10000
SMSALERT_MAX_ATTEMPTS=2
SMSALERT_SEND_FOLLOWUP=false

# Google Maps Platform (server-side)
GOOGLE_MAPS_SERVER_API_KEY=
GOOGLE_GEOCODING_ENABLED=true
GOOGLE_PLACES_ENABLED=true
GOOGLE_PLACES_PHONE_FIELDS_ENABLED=false

# Firebase (only if used)
FCM_ENABLED=false
FCM_PROJECT_ID=
GOOGLE_APPLICATION_CREDENTIALS=

# Web Firebase config only where needed by existing PWA
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_VAPID_KEY=
```

Rules:
- Do not commit real values.
- If the Structured Template integration URL already embeds the API key, treat the complete URL as a secret and redact it from logs.
- Do not store generated provider request body with actual key or recipient data in source control.
- If no DLR webhook secret/signature is supported, do not pretend the webhook is authenticated; implement the provider-approved secure alternative and document residual risk.
- Fail application startup only for missing mandatory core settings; optional services such as Google phone details and FCM should disable gracefully.

## 26. Cost and usage controls

- SMSAlert SMS is a paid/credit-based service beyond any account trial credits; do not claim unlimited free SMS.
- A long message can split into multiple SMS segments; cost may be greater than one credit per SOS.
- Do not hardcode current SMSAlert rates. Show configured provider balance only if a supported API exists; otherwise direct administrators to provider dashboard.
- Create per-user/per-event SMS limits and idempotency to prevent abuse or duplicate spending.
- Add global emergency send rate limits and admin alerts for abnormal volume.
- Use a DLT-approved compact fallback when data unavailable; don't dynamically alter DLT-approved text to reduce length.
- Google Geocoding/Places usage may incur costs depending on current SKU and account thresholds. Restrict keys, set quotas/billing alerts and use minimal field masks.
- FCM is a no-cost Firebase product, but hosting, database, compute, mobile data and other Firebase products can cost money.
- Never send a second SMS just because the API call timed out; reconcile uncertain provider state first.

## 27. Monitoring and audit metrics

Track without exposing patient details:
- SOS events created and event creation latency.
- GPS capture success/failure and accuracy bands.
- Geocoding/Places latency, error and quota counts.
- Number of emergency events missing hospital phone.
- Number of events missing verified ambulance contacts.
- SMSAlert request count, acceptance count, rejection count, latency and response classes.
- SMSAlert DLR delivered/failure/pending/unknown counts.
- Credit/segment usage if provider exposes it.
- FCM accepted/failed/invalid token counts.
- Helper contact configured/consent state counts.
- Share token open/expired/revoked counts.
- Duplicate SOS and throttling counts.

Alerts:
- SMSAlert authentication failures.
- Insufficient balance/credit response.
- DLT/header/template/PE–TM rejection spikes.
- DLR callback stopped arriving.
- Provider request timeout/5xx increase.
- Google API quota exhaustion.
- Stale ambulance directory records.
- Unusual SOS volume from an account/device.

Do not use patient phone or GPS coordinates as metric labels.

---

# PART I — RELEASE CHECKLIST AND PRODUCT DECISIONS

## 28. Release checklist

### Product
- [ ] Patient presses SOS once; SMS is fully automatic.
- [ ] No WhatsApp/manual SMS composer remains in Emergency Intelligence.
- [ ] Helper phone is configured and consented before SOS.
- [ ] SMS contains patient name and phone.
- [ ] SMS contains current location and patient Google Maps link when available.
- [ ] SMS contains nearest hospital name, address, phone when verified/available, and Google Maps link.
- [ ] SMS contains verified ambulance contact when available and fixed 112 instruction.
- [ ] Missing data uses an approved fallback; no data is invented.
- [ ] SMS text matches the approved DLT template exactly.

### Provider integration
- [ ] API key is stored only in server-side secret configuration.
- [ ] Exact Structured Template integration URL and JSON body are taken from SMSAlert dashboard.
- [ ] Sender ID is approved and linked to the selected template.
- [ ] PE ID, DLT template, variable tags, PE–TM chain, URL/callback-number whitelist and message category confirmed.
- [ ] More-than-three-variable approval/justification completed where required.
- [ ] Real controlled test SMS succeeds.
- [ ] DLR webhook or pull-report process verified.
- [ ] Provider accepted is not displayed as delivered.
- [ ] API key and generated integration URL are absent from logs/frontend/repository.

### Technical
- [ ] Existing repository conventions reused.
- [ ] Database migrations reviewed and reversible where practical.
- [ ] SOS event creation is durable and idempotent.
- [ ] Outbox/job retries are bounded and safe.
- [ ] Duplicate SMS prevented.
- [ ] Google keys restricted and quotas configured.
- [ ] FCM is optional and independent of SMS.

### Privacy and security
- [ ] Helper consent stored.
- [ ] Location-sharing purpose explained.
- [ ] Share tokens are random, hashed, expiring and revocable.
- [ ] Helper/event authorization tests pass.
- [ ] Logs contain no secret or unnecessary precise location.
- [ ] Admin directory changes are audited.
- [ ] Data retention policy approved.

### Testing and operations
- [ ] GPS permission-denied/offline tests pass.
- [ ] SMSAlert accepted/failed/timeout/DLR tests pass.
- [ ] DLT mismatch and no-credit cases tested safely.
- [ ] FCM and no-FCM flows tested.
- [ ] Test SMS sent only to authorized test numbers.
- [ ] 112 dialer action tested without placing a real emergency call.
- [ ] Monitoring and support runbook prepared.

## 29. Open decisions (do not block implementation of confirmed pieces)

The coding agent should inspect current repository and provider dashboard first. Only request user clarification when an essential value is genuinely absent.

1. Does the project already contain the exact SMSAlert Structured Template Integration URL and generated JSON request body in local environment/configuration? If not, ask the user to add them privately or provide a redacted sample body with secret values removed.
2. Is the nine-variable template fully DLT-approved for the required message category and sender? Dashboard structured-template creation alone is not proof.
3. Does the chosen Structured Template endpoint support a DLR callback or must the project use the provider report-pull endpoint?
4. What exact callback payload and authentication mechanism does SMSAlert support for this account?
5. Is a separately approved fallback template available for cases where hospital/ambulance data is missing? If not, implement status/fallback page handling but do not send an unapproved altered SMS body.
6. Is Google Places phone-number field billing approved? Default disabled until confirmed.
7. Is FCM already configured? Preserve existing integration; do not make it a requirement for SMS.

## 30. Final implementation summary

The final Medicare AI Emergency Intelligence SMSAlert MVP must work as follows:

1. Patient configures one trusted helper and records consent before an emergency.
2. Patient presses SOS once.
3. Medicare immediately creates a durable emergency event.
4. Medicare captures a one-time current GPS location with accuracy and timestamp.
5. Backend resolves the address and finds the nearest hospital with Google Places, then obtains a phone only when returned/verified and permitted.
6. Backend retrieves an active, recently verified ambulance contact from Medicare's own database.
7. Backend maps patient, location, hospital and ambulance values to the approved SMSAlert Structured Template.
8. SMSAlert automatically sends the SMS to the helper's stored phone number. Patient does not open a messaging app or press Send.
9. FCM may additionally notify a helper who has registered a Medicare device.
10. Medicare stores provider references and updates final delivery status using DLR/report reconciliation.
11. Helper can act on the information and open a protected emergency details page.
12. Medicare preserves Call Helper and Call 112 options even when location, Google APIs, SMSAlert or FCM fail.

The result is an automated emergency communication and coordination feature—not an ambulance dispatch or medical diagnosis system.

---

# PART J — REFERENCES

## Existing Medicare AI source document

- `Medicare_AI_Emergency_Intelligence_PRD_Architecture_Design_Phase_Plan(1)(4).md` — original Emergency Intelligence PRD. Reuse existing architecture and preserve its privacy, Google Maps-only, FCM, emergency event, ambulance directory and failure-handling decisions unless this document explicitly updates them.

## SMSAlert official documentation

- Structured Template guide: https://kb.smsalert.co.in/knowledgebase/structured-template/
- SMS API India and DLT guide (published 28 November 2026): https://kb.smsalert.co.in/blogs/sms-api-india/
- SMSAlert website: https://www.smsalert.co.in/

## TRAI / DLT references

- TRAI direction dated 12 May 2023 regarding more than three content-template variables, justifications, variable pre-tagging, 30% fixed content, and whitelisted URLs/callback numbers: https://www.trai.gov.in/sites/default/files/2024-09/Direction_12052023.pdf
- TRAI press release dated 18 November 2025 requiring variable pre-tagging: https://www.trai.gov.in/sites/default/files/2025-11/PR_No.133_of_2025.PDF

## Google Maps Platform

- Google Places API (New), Nearby Search: https://developers.google.com/maps/documentation/places/web-service/nearby-search
- Google Places API (New), Place Details: https://developers.google.com/maps/documentation/places/web-service/place-details
- Google Places field masks / data fields: https://developers.google.com/maps/documentation/places/web-service/data-fields
- Google Geocoding API: https://developers.google.com/maps/documentation/geocoding/overview
- Google Maps URLs: https://developers.google.com/maps/documentation/urls/get-started
- India Maps pricing: https://developers.google.com/maps/billing-and-pricing/pricing-india

## Firebase

- Firebase Cloud Messaging pricing: https://firebase.google.com/pricing
- FCM server environment: https://firebase.google.com/docs/cloud-messaging/server-environment
- FCM HTTP v1: https://firebase.google.com/docs/cloud-messaging/send/v1-api
- FCM web setup: https://firebase.google.com/docs/cloud-messaging/web/get-started

---

**End of specification.**
