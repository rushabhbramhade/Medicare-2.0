# Medicare AI — Emergency Intelligence

> **Document type:** Product Requirements Document (PRD) + Architecture + UX Design + Database/API Design + Implementation Plan  
> **Version:** 1.0  
> **Status:** Implementation-ready proposal; validate against the current repository before coding  
> **Last updated:** 13 December 2026  
> **Primary market:** India  
> **Mapping requirement:** Google Maps Platform only. **Do not use OpenStreetMap, OSM tiles, Nominatim, Overpass, or OSM-based providers.**

---

## 0. Instructions for AI Coding Agents

This document is the product and engineering source of truth for the Medicare AI Emergency Intelligence feature.

When implementing this feature:

1. Read this entire document before changing code.
2. Inspect the existing repository, package manager, monorepo structure, authentication, database, API conventions, environment configuration, UI components, and deployment setup.
3. Reuse the project's existing stack and conventions. Do not create a second backend, database, design system, or authentication system if one already exists.
4. Do not introduce OpenStreetMap or any OSM-derived service.
5. Do not hard-code Google API keys, Firebase service-account credentials, WhatsApp tokens, phone numbers, or patient data.
6. Do not claim that a helper was notified, a WhatsApp message was delivered, a call was connected, or an ambulance was dispatched unless the relevant provider confirms that exact state.
7. Prioritize creating the emergency event and notifying the helper. Nearby-service lookup must not delay the first emergency alert.
8. Build the free-first scope first. Treat WhatsApp Cloud API and automated telephony as optional integrations that can create costs.
9. Add tests for permission denial, unavailable GPS, network failure, duplicate SOS taps, notification failure, and expired emergency links.
10. Never use real emergency numbers or real patients for automated tests. Use test fixtures and sandbox numbers.
11. Keep the implementation privacy-first. Only authorized users should be able to access a patient's precise location or emergency details.
12. If the current repository differs from the assumptions below, document the difference and adapt the design without silently replacing the existing architecture.

**Important product truth:** A fully automatic WhatsApp message to an arbitrary helper is not a zero-cost capability. FCM can send a free push notification to a helper's registered Medicare app/PWA installation. WhatsApp automatic delivery requires the official WhatsApp Business Platform and may be charged. A `wa.me` link only opens a pre-filled message; a human must press Send.

---

# Part A — Product Requirements Document (PRD)

## 1. Product Overview

### 1.1 Feature name

**Medicare AI — Emergency Intelligence / Emergency SOS**

### 1.2 Purpose

Emergency Intelligence helps a patient quickly share an emergency alert and their current location with a pre-configured helper. It also presents nearby hospitals and verified ambulance contact information, with Google Maps links for navigation.

The feature should reduce the number of actions and the time required to communicate an emergency. It must remain useful when some services fail. It is an assistance and communication feature; it is **not** an emergency dispatch service, medical diagnosis system, or guarantee that help has been sent.

### 1.3 Problem statement

During an emergency, a patient may be unable to search for a contact, explain their location, identify a nearby hospital, or find a trustworthy ambulance number. They may also have limited time, poor connectivity, or difficulty interacting with the phone.

Medicare AI should bring the most important actions into one flow:

- Activate SOS.
- Capture the patient's current location with permission.
- Create an emergency event.
- Notify the configured helper through an available automatic channel.
- Show the helper-call action and India's emergency number 112.
- Find nearby hospitals using Google Places.
- Show verified ambulance contact details from Medicare's own directory.
- Share the address and Google Maps location link.
- Track the status of the emergency event and notification attempts.

### 1.4 Product goals

1. Make SOS activation fast and simple.
2. Capture and share a timestamped location, including its reported accuracy.
3. Automatically notify a helper through Firebase Cloud Messaging when the helper has a registered, notification-enabled Medicare installation.
4. Present nearby hospitals and their available contact information, while clearly labelling unverified or unavailable details.
5. Present verified ambulance-provider phone numbers from a curated directory.
6. Provide one-tap user-initiated calling actions for the helper and 112.
7. Provide an optional WhatsApp route without falsely promising free or automatic delivery.
8. Maintain an auditable event and notification history.
9. Work safely when GPS, internet, Google APIs, FCM, or WhatsApp are unavailable.

### 1.5 Non-goals

The first release will **not**:

- Dispatch an ambulance or guarantee ambulance availability.
- Guarantee that a hospital has emergency beds, doctors, oxygen, trauma facilities, or current capacity.
- Automatically contact police, hospitals, or ambulance providers through an unverified directory.
- Diagnose the patient's condition or choose a hospital based on clinical triage.
- Track the patient's location continuously by default.
- Make silent phone calls from a website.
- Send automatic WhatsApp messages through unofficial WhatsApp Web automation or browser scraping.
- Replace India's official emergency response system (112).
- Guarantee delivery under airplane mode, no mobile data, dead battery, disabled notifications, or provider outages.

### 1.6 Target users

| User | Description | Main need |
|---|---|---|
| Patient | Registered Medicare AI user | Activate SOS and share location quickly |
| Helper / emergency contact | Trusted person selected by the patient | Receive alert, view location, call patient, and help arrange assistance |
| Medicare administrator | Authorized support/operations user | Maintain ambulance contacts and investigate failed notifications |

### 1.7 Key assumptions

- Medicare AI already has user authentication and a persistent database.
- The project uses a React/Next.js frontend, a Node.js backend, and PostgreSQL or an equivalent existing relational database. Confirm exact frameworks and folder names from the repository before implementation.
- The project may be a web application/PWA first. A native Android application is a separate enhancement unless one already exists.
- A helper's phone number and WhatsApp number may be the same, but they must be stored as separate fields because they can differ.
- The helper must explicitly agree to be an emergency contact and receive alerts.
- The user must grant location permission when location is requested.
- Google Maps Platform is the only map/place provider in this feature. Google Maps URLs are used to open shared coordinates or a hospital in Google Maps.

---

## 2. Scope and Release Strategy

### 2.1 MVP scope — free-first

| ID | Requirement | MVP behaviour |
|---|---|---|
| SOS-01 | Emergency profile | Patient can add/update helper's name, phone, WhatsApp number, relationship, and consent |
| SOS-02 | Patient contact | Store patient's phone and optional WhatsApp number |
| SOS-03 | SOS activation | Patient can activate SOS from the Emergency screen |
| SOS-04 | Location capture | Request current GPS location and capture latitude, longitude, accuracy, and timestamp |
| SOS-05 | Address lookup | Use Google Geocoding API if configured and within budget; retain coordinates if unavailable |
| SOS-06 | Map link | Generate a Google Maps URL directly from coordinates; this does not require a Maps API key |
| SOS-07 | Emergency event | Create a durable event in the backend before doing slow lookups |
| SOS-08 | Automatic helper alert | Send FCM push to the helper's registered Medicare app/PWA installation |
| SOS-09 | Emergency detail page | Helper opens a protected, time-limited emergency link or an authenticated event page |
| SOS-10 | Hospital discovery | Search nearby hospitals through Google Places API (New), subject to configured API budget |
| SOS-11 | Hospital calling | Show hospital phone number only when returned by an entitled API field or a separately verified directory |
| SOS-12 | Ambulance directory | Display verified ambulance-provider contacts maintained by Medicare administrators |
| SOS-13 | Call helper | Provide a user-initiated `tel:` / native dialer action |
| SOS-14 | Call 112 | Provide a prominent 112 dialer action; never claim that a call was placed automatically |
| SOS-15 | WhatsApp fallback | Provide a pre-filled `wa.me` link; user must press Send |
| SOS-16 | Status tracking | Record event state and provider notification status |
| SOS-17 | Failure handling | Provide useful fallbacks when location, network, Google, or FCM is unavailable |
| SOS-18 | Cancellation | Patient can mark an accidental SOS as cancelled; helper receives a correction/update where possible |
| SOS-19 | Audit | Record creation, notification attempts, cancellation, and authorized access |

### 2.2 Later / optional integrations

| Feature | Integration | Cost/constraint |
|---|---|---|
| Automatic WhatsApp alert | Official WhatsApp Business Platform Cloud API | Meta message charges may apply; template/consent rules apply |
| Direct call to helper | Native Android `ACTION_CALL` after permission and policy review | Not available to a normal website; OS/app permission and restrictions apply |
| Automated voice call from server | Telephony provider | Generally paid; not part of free MVP |
| Native Android app | Kotlin or existing React Native/Capacitor stack | Adds mobile build/release work |
| Continuous live location | Native location service and time-limited sharing | Additional permission, battery, privacy, and app-store policy requirements |
| SMS fallback | SMS gateway | Paid in most production cases; not part of free MVP |

### 2.3 Explicit free-tier definition

“Free-first” means the application is designed to operate without a paid WhatsApp provider or telephony provider for the MVP. It does **not** mean that every third-party API, hosting provider, mobile data connection, or production-scale usage will always cost zero.

- FCM is listed as a no-cost Firebase product.
- Google Maps Platform has monthly free usage thresholds for eligible India-based billing accounts. Caps vary by SKU/tier and can change.
- Google Place phone-number fields can trigger a higher Places SKU tier than basic place identity/location fields.
- WhatsApp automatic messaging and server-originated telephone calls are not guaranteed free.
- Set billing alerts, quotas, API restrictions, and hard application-side usage limits before production use.

---

## 3. User Stories

### 3.1 Patient stories

- As a patient, I want to save a trusted helper so that I do not need to enter their number during an emergency.
- As a patient, I want to activate SOS with one clear action.
- As a patient, I want Medicare to capture my current location and display the address and map link.
- As a patient, I want the helper to receive an emergency push notification automatically when they have Medicare notifications enabled.
- As a patient, I want to see nearby hospitals and verified ambulance contacts.
- As a patient, I want to call my helper or 112 from the emergency screen.
- As a patient, I want to cancel a false alarm and send a correction.

### 3.2 Helper stories

- As a helper, I want to receive a prominent emergency notification.
- As a helper, I want to open the patient's location on Google Maps.
- As a helper, I want to see the timestamp and accuracy of the location so I know how recent and precise it is.
- As a helper, I want to call the patient, a nearby hospital, or a listed ambulance provider.
- As a helper, I want to know whether the event is active or cancelled.

### 3.3 Administrator stories

- As an administrator, I want to add, verify, update, and deactivate ambulance contacts.
- As an administrator, I want to view notification failure records without exposing unnecessary patient information.
- As an administrator, I want to audit who accessed emergency details.

---

## 4. Functional Requirements and Acceptance Criteria

### FR-01 — Emergency profile setup

**Inputs**
- Patient phone number (from the authenticated account where possible).
- Patient WhatsApp number (optional if different from phone number).
- Helper full name.
- Helper phone number.
- Helper WhatsApp number (optional if different from phone number).
- Relationship (optional).
- Consent/confirmation that the helper agreed to be an emergency contact.

**Acceptance criteria**
- Phone numbers are normalized to E.164 format (for example, `+9198XXXXXXXX`).
- The UI clearly distinguishes phone and WhatsApp numbers.
- The patient cannot save a blank helper phone number.
- Consent state and confirmation timestamp are stored.
- The helper can be changed or removed by the patient.
- Do not expose phone numbers to other patients.
- Do not label a helper number “verified” unless a real verification process has completed.

### FR-02 — SOS activation

**Acceptance criteria**
- The Emergency screen has one prominent SOS action.
- The action immediately creates an emergency event using an authenticated backend request and an idempotency key.
- The UI immediately shows “Emergency request started” only after the event creation request succeeds.
- A rapid repeat tap does not create multiple active events for the same user unless the product explicitly supports multiple incidents.
- A short, visible cancellation option is available for accidental activation. Do not create a long confirmation flow that delays alerting.
- The app does not claim that the helper has received the alert until the provider response/status supports that statement.

### FR-03 — Location capture

**Web/PWA**
- Use browser Geolocation API on HTTPS.
- Request permission in context and explain why location is required.
- Capture latitude, longitude, reported horizontal accuracy, and capture timestamp.
- If permission is denied or location times out, continue the emergency event and show a manual address/location fallback.

**Android native (optional)**
- Request foreground location first.
- Only request background location if a separately approved continuous-location feature truly needs it. The SOS MVP should normally capture a one-time location while the app is visible.
- Do not collect continuous location before SOS activation.

**Acceptance criteria**
- Location accuracy and timestamp are stored.
- UI says “Current location” only when the capture is recent and successful.
- UI uses “Last known location” when using a previously stored point, and shows its timestamp.
- No address is fabricated when reverse geocoding fails.

### FR-04 — Address and Google Maps link

- If Google Geocoding is configured, reverse-geocode the captured coordinates.
- If geocoding fails, keep coordinates and the Google Maps URL.
- The map URL format is:

```text
https://www.google.com/maps?q={latitude},{longitude}
```

- Use Google Maps URLs for opening map/search/navigation. A Maps URL itself does not require an API key.
- Do not use OSM tiles, OSM geocoding, Nominatim, Overpass, or OSM-derived data.

### FR-05 — Nearby hospital discovery

- Use Google Places API (New) Nearby Search.
- Search around the patient's captured coordinates with a configurable radius (initial default: 5 km; configurable by environment/product settings).
- Return a small, distance-relevant list (initial default: up to 5 hospitals).
- Request only required fields using an explicit field mask.
- Display name, address, location, Google Maps URI or generated Maps URL, and distance when available.
- Request a hospital phone number only when the Google API SKU/cost is approved or use a separately verified Medicare directory.
- Show a clear source label such as “Google Maps listing” or “Medicare-verified directory”.
- Show “Call to confirm emergency availability” where appropriate.
- Do not claim emergency beds, ambulance availability, ICU availability, or hospital capability unless verified through a dedicated data source.

### FR-06 — Ambulance directory

- Maintain a Medicare-controlled directory of ambulance providers.
- Required fields: provider name, phone number, service area, address or coverage notes, verification status, last verified timestamp, and active status.
- Directory entries must be added/updated by an authorized administrator.
- In the patient UI, show only active and recently verified entries for the patient's area.
- The UI must say “Contact provider to confirm availability.”
- If no verified provider is found, prominently show India's emergency number 112 and do not invent a provider.
- A listed provider is a contact option; it is not a confirmed ambulance dispatch.

### FR-07 — Automatic FCM notification

- The helper must have a registered Medicare web/PWA or mobile app installation and grant notification permission.
- The app stores the helper's FCM installation/registration identifier securely against the helper account/device.
- Backend sends a high-priority, user-visible emergency alert through Firebase Admin SDK / FCM HTTP v1 from a trusted server environment.
- The push body should avoid putting sensitive medical information or exact coordinates in the lock-screen notification.
- Push deep-links to an authenticated or time-limited protected emergency detail page.
- Record FCM request result and provider response. Do not equate FCM accepted with human read/seen.
- If the helper has no valid FCM registration, mark this channel unavailable and expose configured fallback options.

### FR-08 — WhatsApp fallback (free)

- Generate a `wa.me` URL with a URL-encoded emergency message.
- Opening the link must be initiated by a direct user action, such as the patient pressing “Share on WhatsApp”.
- The helper's WhatsApp number is the recipient in the link.
- The patient still must press Send inside WhatsApp.
- Never label this method as automatic or sent until the UI/app is actually informed by a separate delivery confirmation (which Click-to-Chat does not provide).

### FR-09 — WhatsApp automatic integration (optional)

- Use only the official WhatsApp Business Platform Cloud API.
- Store credentials only on the backend in secret storage/environment configuration.
- Obtain and store appropriate opt-in/consent for emergency notifications.
- Use an approved message template when required by Meta's rules.
- Store message ID and provider status webhooks where supported.
- Treat charges as an operational cost. Do not promise zero-cost automatic WhatsApp messaging.
- If WhatsApp API is not configured or fails, FCM remains the primary automatic app notification channel.

### FR-10 — Phone call actions

**Web/PWA MVP**
- Use `tel:+91...` or a click-to-call link to open the device dialer.
- User confirms and places the call in the native dialer.
- Do not claim the call started or connected based only on opening the dialer.

**Native Android enhancement**
- Prefer Android `ACTION_DIAL` for the initial release because it presents the number and requires the user to tap Call.
- Direct `ACTION_CALL` to the helper may be considered only after permission, user-consent, product-policy, and app-store-policy review.
- Android's `ACTION_CALL` cannot be used to call emergency numbers; use a dialer action for 112.
- Never implement silent server-originated phone calls as a free feature.

### FR-11 — Emergency event state and notification tracking

- Create the event before performing external lookups.
- Send the first helper notification as soon as a usable location is available; do not wait for hospital discovery.
- If location takes too long, send an initial alert stating that location is pending and update it when available.
- Record separate states for event, location, hospital lookup, and each notification channel.
- Retry transient FCM/server failures with bounded exponential backoff and idempotency.
- Do not retry forever or send duplicate alerts without a deduplication key.

### FR-12 — Privacy and authorization

- Use authenticated access for patient profile, emergency history, and admin directory management.
- Use short-lived, cryptographically random helper-share tokens if a helper must open an event without signing in.
- Store only a hash of share tokens in the database.
- Make share links expire and allow them to be revoked after cancellation/closure.
- Record access and revoke tokens at event close/expiry.
- Do not put raw patient data, exact location, or phone numbers in public URLs or push notification text.

---

## 5. Non-functional Requirements

| Category | Requirement |
|---|---|
| Reliability | Event creation must be durable before secondary provider lookups |
| Performance | Show immediate SOS feedback; external hospital search should not block the first alert |
| Security | Authentication, authorization, input validation, rate limiting, secret management |
| Privacy | Minimal collection; purpose-specific consent; event-based location sharing |
| Accessibility | Large SOS target, strong contrast, keyboard support, screen-reader labels, plain language |
| Resilience | Graceful fallback for denied GPS, no internet, API quota limit, FCM failure, and missing helper device |
| Auditability | Event timeline and notification attempt records |
| Observability | Structured logs, correlation ID, provider latency/failure metrics, alerts for repeated errors |
| Maintainability | Provider adapters and clear module boundaries |
| Cost control | Google API quotas, field masks, usage monitoring, and alerts |
| Data integrity | Idempotency and transactional event creation |
| Localization | Initial English; design strings for future Indian language support |

### 5.1 Performance targets (initial engineering targets, not provider guarantees)

- SOS request acknowledgement: target p95 under 2 seconds when the backend is reachable.
- Create event before hospital search.
- Start FCM request immediately after event and recipient/device resolution.
- Nearby hospitals: target p95 under 5 seconds, but show a loading state and do not delay the first helper alert.
- All external integrations have request timeouts and bounded retries.

These targets depend on user connectivity, device state, third-party service availability, and hosting performance. They are not emergency-response SLAs.

---

# Part B — UX and UI Design Specification

## 6. Design Principles

1. **Emergency first:** SOS is visually dominant and easy to reach.
2. **Low cognitive load:** Use short instructions and clear labels.
3. **No false certainty:** Differentiate “request created”, “push accepted”, “message delivered”, “helper opened”, and “call connected”.
4. **Location transparency:** Always show the location timestamp and accuracy when available.
5. **Accessible controls:** Large touch targets, readable text, high contrast, and no reliance on colour alone.
6. **Fail-safe:** Keep the 112 dialer action available even when Google or FCM fails.
7. **Privacy-aware:** Do not display or broadcast more health information than needed.

## 7. Screens and Components

### 7.1 Emergency profile setup

**Screen title:** Emergency Contacts

Fields:
- Patient phone number (read-only if sourced from verified account).
- Patient WhatsApp number (optional).
- Helper name.
- Helper phone number.
- Helper WhatsApp number (optional; can copy helper phone number).
- Relationship (optional).
- Consent checkbox: “I have informed this person and they agree to be my emergency contact.”

Actions:
- Save contact.
- Test notification (test mode only; never sends a real emergency alert).
- Edit/remove contact.

Validation:
- Validate country code and phone format.
- Display masked numbers after save.
- Warn if the helper has not registered a Medicare device for push alerts: “Automatic app alerts are not enabled for this helper. Invite them to install Medicare AI and enable notifications.”

### 7.2 Emergency home card

Components:
- Large red SOS button.
- Text: “Emergency? Press and hold to alert your helper.” (A brief hold can reduce accidental activation; do not add a long confirmation process.)
- Helper name and masked phone.
- Small status indicator: “Emergency contact configured” or “Set up emergency contact”.
- Secondary quick action: Call 112.

Interaction:
- On activation, start event creation and location capture immediately.
- Show an “Undo / Cancel false alarm” control with a brief accessible countdown or clear cancellation action.
- Do not hide the 112 button behind setup or location lookup.

### 7.3 Active SOS screen

Display:
- “Emergency request started” (only after backend event creation).
- Event reference ID (human-readable short ID).
- Location state: Getting current location / Current location captured / Location unavailable.
- Address or coordinates.
- Accuracy, e.g. “GPS accuracy approximately 25 m”.
- Captured-at timestamp.
- Helper alert status, e.g. “Push request accepted by notification service” (not “helper received” unless confirmed by client acknowledgement).
- Buttons: Call helper, Call 112, Share on WhatsApp, View nearby hospitals, View ambulance contacts, Cancel false alarm.

### 7.4 Helper emergency detail page

Display:
- Red emergency banner and event status.
- Patient name and callback phone number, subject to patient's sharing settings.
- Current/last-known location with timestamp and accuracy.
- “Open in Google Maps” button.
- Nearby hospitals: name, address, source, phone (if available), map/navigation link.
- Verified ambulance providers: name, phone, service area, last verified date.
- 112 information.
- “Call patient” action.
- Clear “This does not confirm an ambulance has been dispatched” note.

Privacy:
- Use an expiring share token or helper login.
- Do not index the page in search engines.
- Require no-store/private cache headers for sensitive pages where appropriate.

### 7.5 Emergency history

Patient can see:
- Event date/time.
- Status: Active, Cancelled, Closed, or Failed.
- Location-sharing status.
- Notification channel statuses.

Do not present “delivered” if only a send request was accepted.

### 7.6 Admin ambulance directory

Admin-only page:
- Search provider by city/service area.
- Add/edit/deactivate provider.
- Store last verified timestamp and verifier.
- Require a phone number and service area before activation.
- Show stale/unverified records and prevent them from being shown as verified.

## 8. Design System Guidance

Use the existing Medicare AI design tokens and components. Do not introduce a separate design system.

Suggested semantic tokens:

| Token | Intended use |
|---|---|
| `emergency.danger` | SOS button and emergency alert state |
| `status.success` | Confirmed successful provider response |
| `status.warning` | Location pending, stale directory record, or partial service |
| `status.neutral` | Information and inactive states |
| `surface.primary` | Main content background |
| `surface.secondary` | Secondary cards and supporting content |
| `text.primary` | Main readable content |
| `text.secondary` | Metadata and helper text |

Design rules:
- SOS button must be visually dominant, at least 56 CSS px high, and have a clear text label.
- Use icon + text for statuses; never use colour alone.
- Provide focus indicators and keyboard navigation.
- Support reduced-motion settings.
- Use clear progress states and retry actions.
- Avoid decorative animation that delays or distracts from the SOS flow.

---

# Part C — Technical Architecture

## 9. Recommended Free-first Stack

| Layer | Preferred technology | Why |
|---|---|---|
| Existing frontend | React / Next.js | Reuse Medicare AI UI and routing |
| PWA support | Web App Manifest + Service Worker | Installable experience and web push support |
| Backend | Existing Node.js API | Secure orchestration and integration credentials |
| API validation | Existing validation library (e.g. Zod) | Validate location, phone, and event payloads |
| Database | Existing PostgreSQL | Durable event, contact, provider, and audit records |
| Push notification | Firebase Cloud Messaging | No-cost FCM service for registered app/PWA clients |
| Server FCM integration | Firebase Admin SDK | Send push messages from trusted backend |
| Address lookup | Google Geocoding API | Convert coordinates to a human-readable address |
| Hospital discovery | Google Places API (New) | Discover nearby hospitals and place details |
| Map links | Google Maps URLs | Share/open coordinates and navigation without a Maps key in the URL |
| Ambulance data | Medicare-managed PostgreSQL directory | Allows verification and freshness tracking |
| WhatsApp (optional) | Official WhatsApp Business Platform Cloud API | Automatic WhatsApp delivery, with potential message charges |
| Telephony (optional) | Android native dialer / paid telephony provider | User-initiated calls or optional server-originated calls |
| Monitoring | Existing logging/monitoring stack | Trace requests and integration outcomes |

### 9.1 No OSM rule

The implementation must not use:
- OpenStreetMap map tiles.
- Nominatim.
- Overpass API.
- OSM geocoding or routing wrappers.
- Leaflet configured with OSM tiles.
- Any provider that sources the required map/place data from OpenStreetMap.

Use Google Maps Platform APIs and Google Maps URLs only for map/place functionality in this feature.

## 10. High-level Architecture

```mermaid
flowchart TD
    P[Patient: Medicare Web/PWA or Android App] --> UI[Emergency SOS UI]
    UI --> GEO[Device Location API]
    UI --> API[Medicare Node.js Backend]
    API --> DB[(PostgreSQL)]
    API --> GEOAPI[Google Geocoding API]
    API --> PLACES[Google Places API New]
    API --> FCM[Firebase Cloud Messaging]
    FCM --> H[Helper Registered Medicare Device/PWA]
    H --> DETAIL[Protected Emergency Detail Page]
    DETAIL --> GM[Google Maps URL]
    API --> AMB[(Verified Ambulance Directory)]
    API -. optional .-> WA[WhatsApp Business Cloud API]
    P -. user action .-> TEL[Device Dialer: Helper / 112]
    P -. user action .-> WLINK[WhatsApp wa.me prefilled message]
```

### 10.1 Core architecture rules

- The frontend obtains one-time GPS coordinates after permission and sends them to the backend.
- The backend creates the event before performing slower integrations.
- The backend is the only place that can access FCM service credentials, Google server API keys, and WhatsApp tokens.
- FCM sends a notification to the helper's registered app/PWA device.
- The push opens a protected event detail page.
- Hospital lookup and ambulance-directory lookup run independently from the first notification.
- The helper can access the Google Maps link through the detail page.
- Optional WhatsApp Cloud API is an adapter behind a provider interface; it must not be required for the MVP.

## 11. SOS Sequence Diagram

```mermaid
sequenceDiagram
    actor Patient
    participant UI as Medicare Frontend
    participant API as Node.js API
    participant DB as PostgreSQL
    participant Google as Google Maps APIs
    participant FCM as Firebase FCM
    actor Helper

    Patient->>UI: Press SOS
    UI->>UI: Request current location permission / capture GPS
    UI->>API: POST /emergency/events (coordinates, accuracy, idempotency key)
    API->>DB: Create event + audit record
    DB-->>API: Event ID
    API-->>UI: Event created / active
    API->>FCM: Send helper emergency push
    FCM-->>API: Provider acceptance/error
    API->>DB: Store FCM attempt result
    API->>Google: Reverse geocode and search nearby hospitals
    Google-->>API: Address and nearby places
    API->>DB: Store allowed event metadata / provider reference
    API-->>UI: Update location and nearby service information
    FCM-->>Helper: Emergency push notification
    Helper->>UI: Open protected emergency detail link
    UI->>API: Fetch authorized event details
    API->>DB: Validate access token / helper authorization
    API-->>UI: Patient location, hospitals, ambulance contacts
    Helper->>UI: Open Google Maps / Call patient / Call 112
```

**Implementation note:** If location capture is still pending, create the event with `LOCATION_PENDING` and send a preliminary alert if the patient/helper relationship and device target are known. Add the location in a follow-up update. Do not wait for Places API responses before sending the first alert.

## 12. Suggested Monorepo Placement

Inspect the repository first. If it follows a pnpm/Turborepo pattern, a possible placement is:

```text
apps/
  web/                         # Existing Medicare AI frontend
  api/                         # Existing Node.js API (or current backend app)

packages/
  emergency-domain/            # Shared event/status types and constants
  emergency-validation/       # Shared input schemas
  config/                      # Existing shared config package, if present

apps/web/src/
  features/emergency/
    components/
      EmergencySOSButton.tsx
      EmergencyStatusCard.tsx
      LocationStatus.tsx
      NearbyHospitalList.tsx
      AmbulanceContactList.tsx
      HelperNotificationStatus.tsx
    pages-or-routes/
      EmergencyPage.tsx
      EmergencyProfilePage.tsx
      EmergencyEventPage.tsx
    services/
      location.client.ts
      google-maps-links.ts
      fcm.client.ts

apps/api/src/
  modules/emergency/
    emergency.routes.ts
    emergency.controller.ts
    emergency.service.ts
    emergency.repository.ts
    emergency.schema.ts
    emergency.state-machine.ts
    emergency-location.service.ts
    emergency-hospital.service.ts
    emergency-ambulance.service.ts
    emergency-notification.service.ts
    providers/
      google-geocoding.provider.ts
      google-places.provider.ts
      firebase-fcm.provider.ts
      whatsapp-cloud.provider.ts      # Optional, feature-flagged
    jobs/
      retry-notification.job.ts
```

The names are examples, not a requirement to reorganize the current repository. Follow current file naming, framework routing, dependency injection, and database migration conventions.

---

# Part D — Integrations and Data Flow

## 13. Location Capture

### 13.1 Web/PWA

Use `navigator.geolocation.getCurrentPosition()` over HTTPS. The browser asks the user for permission. Location is not available if the user denies permission, location services are disabled, or the device cannot determine a position.

Suggested client behaviour:

```ts
export type EmergencyLocation = {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  capturedAt: string;
  source: "browser-geolocation" | "android-location" | "manual";
};

export function getEmergencyLocation(): Promise<EmergencyLocation> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
          capturedAt: new Date(position.timestamp).toISOString(),
          source: "browser-geolocation",
        });
      },
      (error) => reject(error),
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      },
    );
  });
}
```

This code is a starting point. Add typed error mapping, cancellation handling, timeout UI, and fallback address entry. Never block the user from opening the dialer for 112 because GPS has failed.

### 13.2 Android native enhancement

- Use Android's location APIs for a one-time SOS location while the app is visible.
- Request `ACCESS_COARSE_LOCATION` and, if the feature needs it, `ACCESS_FINE_LOCATION` at runtime.
- Do not request `ACCESS_BACKGROUND_LOCATION` in the MVP unless the product adds a clearly justified, policy-reviewed continuous-location feature.
- Android 13+ also requires runtime notification permission for visible FCM notifications.
- If implementing a location foreground service in a later phase, follow the current Android foreground-service type and location permission requirements.

### 13.3 Location quality rules

- Store `accuracy_meters` exactly as supplied by the device.
- If accuracy is worse than a configurable threshold (initial suggestion: 500 m), display a “Location may be approximate” warning.
- If the client only has an old coordinate, label it “Last known location” and display the capture time.
- Do not reverse-geocode a location that does not exist.
- Keep the coordinate link available even when address lookup fails.

## 14. Google Maps Platform Integration

### 14.1 APIs

Use:

1. **Geocoding API** — reverse-geocode latitude/longitude into a formatted address.
2. **Places API (New), Nearby Search** — find nearby hospitals by coordinates.
3. **Places API (New), Place Details** — retrieve selected details such as phone number only when cost and field requirements are approved.
4. **Google Maps URLs** — open a patient location or hospital in Google Maps.

### 14.2 Nearby Search request example

Endpoint:

```text
POST https://places.googleapis.com/v1/places:searchNearby
```

Example request body:

```json
{
  "includedTypes": ["hospital"],
  "maxResultCount": 5,
  "rankPreference": "DISTANCE",
  "locationRestriction": {
    "circle": {
      "center": {
        "latitude": 18.5204,
        "longitude": 73.8567
      },
      "radius": 5000
    }
  }
}
```

Example minimal field mask (adjust to actual required UI fields and current Google API field/SKU rules):

```text
places.id,places.displayName,places.formattedAddress,places.location
```

The Places API requires a field mask. Do not use `*` in production. Requesting `nationalPhoneNumber` or `internationalPhoneNumber` moves the request to a higher pricing tier than basic place information. Review the current field-to-SKU mapping before enabling phone-number retrieval.

### 14.3 Google Maps URL formats

Patient coordinate:

```text
https://www.google.com/maps?q={latitude},{longitude}
```

Hospital place/search destination:

```text
https://www.google.com/maps/search/?api=1&query={urlEncodedHospitalNameAndAddress}
```

Directions to a hospital:

```text
https://www.google.com/maps/dir/?api=1&destination={urlEncodedHospitalNameAndAddress}
```

Use URL encoding. Do not build a URL by concatenating untrusted raw text without encoding.

### 14.4 Cost and key security

- Use a separate Google Cloud project/API key for Medicare AI where possible.
- Restrict browser keys by HTTP referrer and API; restrict server keys by server/IP/application as supported.
- Do not expose server API keys in frontend JavaScript.
- Set quotas and billing alerts.
- Record request counts by API/SKU.
- Avoid repeated lookup calls on each UI render; memoize/call once per SOS event.
- Use only fields the feature needs.
- Follow Google Maps Platform terms and attribution/caching policies for Places content.
- The monthly no-cost threshold is not a promise that all fields or all Maps SKUs are free.

## 15. Firebase Cloud Messaging Integration

### 15.1 Required components

- Firebase project.
- FCM enabled for the app.
- Web Push VAPID configuration for web/PWA clients.
- Firebase Messaging service worker for web/PWA.
- Firebase Android SDK if a native Android app exists.
- Firebase Admin SDK or FCM HTTP v1 from the trusted Node.js backend.
- Secure storage for service-account credentials / workload identity.
- A database table for helper device registrations.

### 15.2 Registration flow

1. Helper signs into Medicare AI.
2. Medicare explains that emergency push notifications are optional but needed for automatic app alerts.
3. Helper grants browser/OS notification permission.
4. Client registers with FCM and obtains the current installation/token identifier using the supported SDK approach.
5. Client sends the identifier to the authenticated backend.
6. Backend stores it against the helper user/device, platform, last-seen timestamp, and active status.
7. User can revoke the device registration or disable notifications.

### 15.3 Notification payload example

Send only minimal content in the visible push message:

```json
{
  "notification": {
    "title": "Medicare AI: Emergency Alert",
    "body": "Your emergency contact has requested assistance. Tap to view the alert."
  },
  "data": {
    "eventId": "evt_public_short_id",
    "deepLink": "https://medicare.example/emergency/share/ONE_TIME_TOKEN",
    "type": "EMERGENCY_SOS"
  }
}
```

Do not include full medical history, exact coordinates, patient address, or full phone numbers in a lock-screen payload.

### 15.4 Notification status terminology

Use accurate statuses:

- `QUEUED`: Medicare has queued the notification.
- `PROVIDER_ACCEPTED`: FCM accepted the send request.
- `CLIENT_ACKNOWLEDGED`: The helper device/app acknowledged receipt, if the client has an explicit acknowledgement protocol.
- `OPENED`: The helper opened the emergency detail page.
- `FAILED`: Provider returned a permanent failure.
- `RETRY_PENDING`: Temporary failure with a scheduled retry.

Do not call `PROVIDER_ACCEPTED` “delivered” or “read”. Push services do not prove the helper saw the notification.

### 15.5 Web/PWA limitations

FCM Web requires HTTPS and supported browser Push API/service-worker functionality. The helper must have enabled notifications and registered the web app. A helper who has not registered a device cannot receive a Medicare FCM push.

### 15.6 Retry strategy

- Retry transient errors only.
- Use bounded exponential backoff with jitter.
- Use a deduplication key based on `(event_id, recipient_id, channel, notification_type)`.
- Do not retry invalid/unregistered device tokens indefinitely; deactivate stale tokens as appropriate.
- Keep the event itself available even when notification sending fails.

## 16. WhatsApp Integration Strategy

### 16.1 MVP: Click-to-Chat fallback

Build a pre-filled message and open it only after the patient taps “Share on WhatsApp”.

```ts
export function buildWhatsAppLink(
  helperPhoneE164: string,
  message: string,
): string {
  const digitsOnly = helperPhoneE164.replace(/\D/g, "");
  return `https://wa.me/${digitsOnly}?text=${encodeURIComponent(message)}`;
}
```

Example message:

```text
🚨 MEDICARE AI EMERGENCY ALERT

Patient: {patientName}
Patient phone: {patientPhone}

Current location: {formattedAddressOrCoordinates}
Location captured at: {capturedAt}
Reported accuracy: {accuracyMeters} m
Google Maps: {googleMapsUrl}

Nearby hospital: {hospitalName}
Hospital address: {hospitalAddress}
Hospital phone: {hospitalPhoneIfVerified}

Verified ambulance contact: {ambulanceName}
Ambulance phone: {ambulancePhone}

India emergency number: 112

Please contact the patient and call emergency services when needed.
```

Rules:
- The patient must review and press Send in WhatsApp.
- Do not say Medicare automatically sent this message.
- Do not put sensitive medical details in the message unless specifically necessary and consented to.
- A WhatsApp link does not provide message delivery/read confirmation to Medicare.

### 16.2 Later: WhatsApp Cloud API

Use the official Meta WhatsApp Business Platform Cloud API only.

Backend configuration (secrets, never frontend):

```env
WHATSAPP_ENABLED=false
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_WEBHOOK_VERIFY_TOKEN=
WHATSAPP_EMERGENCY_TEMPLATE_NAME=
WHATSAPP_API_VERSION=
```

Implementation requirements:
- Feature flag defaults to false.
- Use the approved business number and template.
- Obtain and record suitable helper opt-in/consent.
- Send only the data required for the emergency alert.
- Process WhatsApp status webhooks when configured.
- Store provider message IDs and delivery states.
- Add request idempotency and retry rules.
- Show cost and usage monitoring in admin settings.
- If credentials are absent or the API is unavailable, fall back to FCM and the manually initiated `wa.me` option.

**Do not use `whatsapp-web.js`, browser automation, QR-session scraping, unofficial WhatsApp APIs, or personal-account automation for production alerts.**

## 17. Calling Integration

### 17.1 Web/PWA behaviour

Use a real user gesture:

```tsx
<a href={`tel:${helperPhoneE164}`}>Call emergency helper</a>
<a href="tel:112">Call emergency number 112</a>
```

The device may open a dialer or phone app. The patient/user confirms the call. The web app cannot truthfully report that the call connected unless the OS/telephony provider supplies that information.

### 17.2 Android native behaviour

- Prefer `Intent.ACTION_DIAL` for the helper call in the first native Android release.
- Direct `Intent.ACTION_CALL` requires `CALL_PHONE` permission and must pass product/security/policy review.
- Use a dialer action for 112; Android documentation states that `ACTION_CALL` cannot be used to dial emergency numbers.
- Never initiate calls unexpectedly when the app is in the background.
- Do not make a server telephony provider a requirement of the free MVP.

---

# Part E — Database and API Design

## 18. Database Model

Use the current database migration framework. The following is a logical schema; align naming conventions, UUID strategy, and ownership with the existing Medicare database.

### 18.1 `emergency_contacts`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `user_id` | UUID | Patient owner |
| `helper_name` | VARCHAR | Required |
| `helper_phone_e164` | VARCHAR | Required |
| `helper_whatsapp_e164` | VARCHAR nullable | Optional; may differ from phone |
| `relationship` | VARCHAR nullable | Optional |
| `consent_confirmed` | BOOLEAN | Must be true before active use |
| `consent_confirmed_at` | TIMESTAMPTZ nullable | Timestamp |
| `is_active` | BOOLEAN | Default true |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 18.2 `emergency_devices`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `user_id` | UUID | Registered helper or patient account |
| `installation_id_or_token` | TEXT | Encrypt at rest; never expose in client responses |
| `platform` | VARCHAR | `web`, `android`, `ios` if supported |
| `device_label` | VARCHAR nullable | Optional user-facing device name |
| `notifications_enabled` | BOOLEAN | Current known permission/setting state |
| `is_active` | BOOLEAN | |
| `last_seen_at` | TIMESTAMPTZ | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 18.3 `emergency_events`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Internal primary key |
| `public_id` | VARCHAR unique | Non-sequential, public short reference |
| `user_id` | UUID | Patient |
| `emergency_contact_id` | UUID nullable | Snapshot of selected helper relation |
| `status` | VARCHAR | Event state |
| `location_status` | VARCHAR | `PENDING`, `CAPTURED`, `UNAVAILABLE`, `MANUAL` |
| `latitude` | DECIMAL(10,7) nullable | Precise location; restrict access |
| `longitude` | DECIMAL(10,7) nullable | Precise location; restrict access |
| `accuracy_meters` | DECIMAL(10,2) nullable | Device-reported accuracy |
| `location_captured_at` | TIMESTAMPTZ nullable | Timestamp of location fix |
| `location_source` | VARCHAR nullable | `browser-geolocation`, `android-location`, `manual` |
| `formatted_address` | TEXT nullable | From Google Geocoding or user input; preserve source label |
| `google_maps_url` | TEXT nullable | Generated from coordinates |
| `cancelled_at` | TIMESTAMPTZ nullable | |
| `closed_at` | TIMESTAMPTZ nullable | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 18.4 `emergency_notifications`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID | Event relation |
| `recipient_user_id` | UUID nullable | Helper Medicare account if available |
| `recipient_phone_masked` | VARCHAR nullable | Store only if operationally required; avoid unnecessary duplication |
| `channel` | VARCHAR | `FCM`, `WHATSAPP`, `EMAIL`, `SMS` if later added |
| `status` | VARCHAR | `QUEUED`, `PROVIDER_ACCEPTED`, `CLIENT_ACKNOWLEDGED`, `OPENED`, `FAILED`, `RETRY_PENDING` |
| `provider_message_id` | VARCHAR nullable | Provider reference |
| `deduplication_key` | VARCHAR unique | Prevent duplicate sends |
| `error_code` | VARCHAR nullable | Normalized error |
| `error_message_safe` | TEXT nullable | Sanitized; do not store secrets |
| `attempt_count` | INTEGER | |
| `last_attempt_at` | TIMESTAMPTZ nullable | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 18.5 `ambulance_services`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `name` | VARCHAR | Required |
| `phone_e164` | VARCHAR | Required |
| `address` | TEXT nullable | Optional |
| `city` | VARCHAR | Required for area matching |
| `service_area` | JSONB or normalized relation | Pincodes/cities/radius; choose existing project pattern |
| `latitude` | DECIMAL(10,7) nullable | Optional provider location |
| `longitude` | DECIMAL(10,7) nullable | Optional provider location |
| `verification_status` | VARCHAR | `UNVERIFIED`, `VERIFIED`, `STALE`, `DISABLED` |
| `last_verified_at` | TIMESTAMPTZ nullable | Required for verified display |
| `verified_by_user_id` | UUID nullable | Admin user |
| `is_active` | BOOLEAN | |
| `created_at` | TIMESTAMPTZ | |
| `updated_at` | TIMESTAMPTZ | |

### 18.6 `emergency_share_tokens`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID | Event relation |
| `token_hash` | TEXT unique | Hash of a cryptographically random token |
| `expires_at` | TIMESTAMPTZ | Short TTL; configurable, e.g. 4–24 hours |
| `revoked_at` | TIMESTAMPTZ nullable | |
| `created_at` | TIMESTAMPTZ | |

### 18.7 `emergency_audit_logs`

| Column | Type | Notes |
|---|---|---|
| `id` | UUID | Primary key |
| `event_id` | UUID nullable | Event relation |
| `actor_user_id` | UUID nullable | Patient/helper/admin/service identity |
| `action` | VARCHAR | `SOS_CREATED`, `LOCATION_ATTACHED`, `PUSH_REQUESTED`, `PUSH_FAILED`, `EVENT_OPENED`, `CANCELLED`, etc. |
| `metadata_safe` | JSONB | No secret/token values; avoid full location unless required |
| `created_at` | TIMESTAMPTZ | |

### 18.8 Indexes and constraints

- Index `emergency_events(user_id, created_at DESC)`.
- Index `emergency_events(status, created_at)`.
- Index `emergency_notifications(event_id, channel, status)`.
- Unique index on notification `deduplication_key`.
- Index `ambulance_services(city, is_active, verification_status)`.
- Index `emergency_devices(user_id, is_active)`.
- Index `emergency_share_tokens(token_hash, expires_at)`.
- Add checks for latitude `-90..90`, longitude `-180..180`, positive accuracy, and normalized phone formats.
- Ensure one active emergency event per patient unless the product explicitly supports multiple active incidents.

### 18.9 Retention

Define an approved retention policy with the project's privacy/legal review. Keep precise GPS information only as long as needed for the stated emergency and audit purpose. Expire/revoke helper-share tokens after the event is closed or the TTL passes. Avoid retaining raw push tokens or precise location indefinitely.

---

## 19. API Contract

Use the existing API prefix/version convention. Example routes below use `/api/v1`.

### 19.1 Emergency profile

`GET /api/v1/emergency/profile`

Returns the current patient's emergency contact and notification readiness. Do not expose raw FCM tokens.

`PUT /api/v1/emergency/profile`

Request:

```json
{
  "helperName": "Asha Sharma",
  "helperPhone": "+919876543210",
  "helperWhatsApp": "+919876543210",
  "relationship": "Family",
  "consentConfirmed": true
}
```

### 19.2 Register push device

`POST /api/v1/notifications/devices`

Request:

```json
{
  "platform": "web",
  "registrationId": "FCM_INSTALLATION_OR_REGISTRATION_ID",
  "notificationsEnabled": true
}
```

The server binds the device to the authenticated account. Never accept a client-supplied `userId` as authoritative.

### 19.3 Activate emergency

`POST /api/v1/emergency/events`

Headers:

```text
Authorization: Bearer <session-token>
Idempotency-Key: <client-generated-uuid>
```

Request:

```json
{
  "location": {
    "latitude": 18.5204,
    "longitude": 73.8567,
    "accuracyMeters": 25,
    "capturedAt": "2026-12-13T08:00:00.000Z",
    "source": "browser-geolocation"
  }
}
```

Location may be omitted if permission is denied or location is pending. The API must still create an emergency event if the user activates SOS.

Response:

```json
{
  "eventId": "evt_7f8a2c",
  "status": "ACTIVE",
  "locationStatus": "CAPTURED",
  "createdAt": "2026-12-13T08:00:01.000Z",
  "message": "Emergency request created. Notification attempts are in progress."
}
```

### 19.4 Get emergency details

`GET /api/v1/emergency/events/:eventId`

- Patient can access their own event.
- Helper can access only when authenticated/authorized or with an unexpired share token.
- Admin access must be role-controlled and audited.
- Do not return unnecessary sensitive fields.

### 19.5 Cancel event

`POST /api/v1/emergency/events/:eventId/cancel`

Request:

```json
{
  "reason": "False alarm"
}
```

The backend updates the event and queues a cancellation update to helper notification channels where possible.

### 19.6 Nearby hospitals

`GET /api/v1/emergency/events/:eventId/hospitals`

Return only the hospital details that are allowed by the Google API terms and the configured field mask. If lookup fails or is disabled, return a clear state instead of fabricated data.

### 19.7 Ambulance contacts

`GET /api/v1/emergency/ambulances?eventId=:eventId`

The backend uses the event coordinates/city and returns only active, verified, sufficiently recent contacts relevant to that area.

### 19.8 Share token

`POST /api/v1/emergency/events/:eventId/share-token`

- Only the patient or authorized service may create a token.
- Token must be generated using a cryptographically secure random generator.
- Store only its hash.
- Return the raw token once; never log it.
- Add an expiry and revocation path.

### 19.9 Standard error shape

```json
{
  "error": {
    "code": "LOCATION_UNAVAILABLE",
    "message": "We could not access your current location. You can still call your helper or 112.",
    "requestId": "req_abc123"
  }
}
```

Use stable machine-readable codes. Never return stack traces, secrets, provider tokens, SQL details, or internal exception messages to clients.

---

## 20. Emergency Event State Machine

Suggested event states:

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> LOCATION_PENDING
    CREATED --> ACTIVE
    LOCATION_PENDING --> ACTIVE: location captured or fallback accepted
    LOCATION_PENDING --> ACTIVE: location unavailable; alert continues
    ACTIVE --> CANCELLED: patient cancels false alarm
    ACTIVE --> CLOSED: event closed
    CANCELLED --> CLOSED
    CLOSED --> [*]
```

Keep location and notification states separate from the main event state. A failed FCM send must not automatically mark the whole emergency event as failed. The patient still needs to see the event and call options.

---

# Part F — Security, Privacy, Safety, and Failure Handling

## 21. Security Requirements

- Use existing authentication and authorization middleware.
- Enforce patient ownership checks on every event/profile endpoint.
- Enforce helper authorization through verified relationship/account mapping or expiring share token.
- Hash share tokens with a secure one-way hash; compare safely.
- Encrypt sensitive secrets and notification tokens at rest where supported.
- Store API credentials in secret manager or protected environment configuration.
- Use HTTPS for all production traffic.
- Validate every request with a schema.
- Normalize phone numbers server-side.
- Apply per-user and per-IP rate limits to SOS creation, share-token creation, and notification triggers.
- Use idempotency keys to prevent duplicate SOS events and notifications.
- Keep public identifiers random/non-sequential.
- Do not place precise GPS in analytics events or ordinary logs.
- Mask phone numbers in admin logs unless full access is needed for an authorized operation.
- Audit admin access to emergency events and ambulance directory changes.
- Use `Cache-Control: no-store` or equivalent for pages/responses containing sensitive event data.
- Add `robots` no-index/no-follow for emergency share pages.

## 22. Privacy and Consent

- Explain why GPS is requested and who can receive it.
- Obtain helper consent/confirmation before activating that person as an emergency contact.
- Explain that FCM alerts require the helper to install/register Medicare and enable notifications.
- Explain that WhatsApp Click-to-Chat requires a human to press Send.
- Explain that WhatsApp Cloud API is a separate opt-in integration and may incur charges.
- Do not share full medical records by default. Emergency location and callback information are the default minimum.
- Share exact location only for the active emergency and approved retention period.
- Allow a patient to remove/change their helper.
- Provide cancellation and token revocation.

## 23. Failure Handling Matrix

| Failure | Expected behaviour | Never do |
|---|---|---|
| GPS permission denied | Create event, mark location unavailable, show manual location and call actions | Block 112/helper call |
| GPS timeout | Use fallback; request retry without blocking alert | Show fake current address |
| Poor accuracy | Show approximate-location warning and accuracy metadata | Label approximate location as exact |
| Internet unavailable | Show dialer actions; explain online alerts/lookups may not work; retry event sync if safe | Claim helper was notified |
| Backend unavailable | Show clear failure and native dialer/112 option | Pretend event was saved |
| Google Geocoding fails | Share coordinates + Google Maps URL | Invent an address |
| Google Places quota exceeded | Show no nearby results and provide 112 + any verified local directory contacts | Hide the emergency actions |
| Hospital has no returned phone | Show map link and “Phone unavailable” | Guess a phone number |
| FCM not configured | Mark push unavailable; show WhatsApp/manual fallback | Claim automatic alert was sent |
| Helper has no registered device | Prompt to invite helper; use configured alternate channel | Treat a phone number alone as an FCM destination |
| FCM invalid token | Deactivate stale token and record error | Retry indefinitely |
| WhatsApp API fails | Preserve event and FCM; show failure state | Claim WhatsApp message delivered |
| WhatsApp Click-to-Chat opened | Show “WhatsApp opened; press Send” | Show “Message sent” |
| Ambulance contact stale | Hide from verified list or mark stale | Display as verified |
| Accidental SOS | Cancel event and send correction if possible | Delete audit record silently |
| Helper share token expired | Ask patient to generate a new link or helper to sign in | Keep expired link accessible |

## 24. Emergency UX Safety Rules

- Keep “Call 112” available without waiting for GPS, Google, or Firebase.
- Do not insert long forms or confirmation dialogs into the SOS flow.
- Make the patient understand whether the system created the event, whether a push request was accepted, and whether the helper opened the link.
- Do not imply a call connected unless verified by call-state integration.
- Do not imply an ambulance was dispatched unless an actual dispatch provider confirms it.
- Do not rank a hospital as clinically suitable based only on distance.
- Encourage the user to contact emergency services directly when immediate assistance is needed.

---

# Part G — Implementation Plan and Phases

## 25. Phase Overview

Build in small, reviewable phases. Each phase must include implementation, tests, documentation, and a demo before moving to the next phase.

| Phase | Name | Main deliverable | Exit criteria |
|---|---|---|---|
| 0 | Repository and integration audit | Confirm actual stack, current auth/database/API conventions, Google/Firebase readiness | Architecture notes approved |
| 1 | Emergency profile | Patient/helper details, consent, settings UI, DB/API | Profile saves, validates, and enforces ownership |
| 2 | SOS event + GPS | SOS screen, event creation, GPS and fallback handling | Durable event created with correct location state |
| 3 | Google Maps intelligence | Reverse geocoding, nearby hospitals, Maps links | Hospital results and fallback are correct; quota protections active |
| 4 | Ambulance directory | Admin CRUD, service-area filtering, verification freshness | Only active and verified records are shown as verified |
| 5 | Automatic FCM notification | Helper device registration and notification delivery | Registered helper receives test and SOS push; statuses accurate |
| 6 | Calling and WhatsApp fallback | `tel:` actions, 112 dialer, pre-filled WhatsApp link | User can open dialer/WhatsApp; UI does not falsely claim send/connect |
| 7 | Optional paid integrations | WhatsApp Cloud API and/or Android direct-call capability | Feature flags, consent, provider status, and cost controls verified |
| 8 | Security, accessibility, and release | Threat review, tests, monitoring, operational runbook | Release checklist complete |

## 26. Phase Details

### Phase 0 — Repository and Integration Audit

Tasks:
- Inspect current monorepo layout and identify frontend/backend app locations.
- Confirm authentication/session mechanism and roles.
- Confirm PostgreSQL setup and migration tool.
- Identify phone-number profile fields and existing contact model, if any.
- Identify current Google Maps key configuration, if any.
- Identify current Firebase project/FCM usage, if any.
- Confirm deployment uses HTTPS.
- Check whether current app is website-only, PWA, React Native, or native Android.
- Record environment variable naming conventions.

Deliverables:
- Short technical discovery note.
- Final module/file placement.
- Environment variable checklist.
- Data migration plan.

### Phase 1 — Emergency Profile

Tasks:
- Add patient emergency contact settings UI.
- Add profile API and database migration.
- Validate E.164 phone numbers.
- Add consent checkbox and timestamp.
- Add readiness indicator for helper FCM registration.
- Add unit/integration tests.

Definition of done:
- Patient can add, update, deactivate, and view their own helper contact.
- Other users cannot view the contact.
- Missing consent blocks activation of that helper as an alert recipient.

### Phase 2 — SOS Event + GPS

Tasks:
- Build emergency home/SOS screen.
- Implement event API and idempotency handling.
- Add location capture and permission-denied fallback.
- Store timestamp and accuracy.
- Add event status view and cancel flow.
- Add dialer actions for helper and 112.

Definition of done:
- A patient can create one active event.
- Duplicate taps do not create duplicate events.
- Event can be created when location is unavailable.
- Call 112 is accessible without GPS or Google API success.

### Phase 3 — Google Maps Intelligence

Tasks:
- Configure restricted Google server API key.
- Integrate reverse geocoding.
- Integrate Nearby Search (New) for hospitals.
- Define field masks and cost/SKU review.
- Build hospital list and Google Maps URL.
- Add rate limits, timeouts, and cache policy compliant with Google terms.

Definition of done:
- Patient sees hospital name/address/map link when API succeeds.
- Missing phone numbers are labelled unavailable, not guessed.
- API failures do not delay the primary helper alert or hide call actions.
- Google usage has quotas and billing alerts.

### Phase 4 — Ambulance Directory

Tasks:
- Add database migration and admin CRUD.
- Add provider verification workflow.
- Add service-area matching.
- Add stale-record detection.
- Add patient/helper UI.

Definition of done:
- Only active verified records are represented as verified.
- Admin edits are audited.
- The system does not claim dispatch or availability.

### Phase 5 — FCM Automatic Notification

Tasks:
- Set up Firebase project/FCM.
- Add web/PWA service worker and permission UX, or Android client setup if a native app exists.
- Add authenticated device registration API.
- Add Firebase Admin SDK backend adapter.
- Add minimal notification payload and protected share link.
- Add delivery-status storage, retry and deduplication.

Definition of done:
- A registered helper test device receives a push notification.
- Invalid tokens are handled.
- A helper without a registered device is clearly shown as not push-enabled.
- Backend status does not confuse provider acceptance with human delivery/read.

### Phase 6 — Calling and WhatsApp Click-to-Chat Fallback

Tasks:
- Add helper `tel:` link.
- Add 112 dialer link.
- Add WhatsApp message template builder.
- Add URL encoding and E.164 normalization.
- Add UI copy explaining the user must press Send.

Definition of done:
- The correct helper number is targeted.
- Message contains location timestamp, accuracy, address/coordinates, Google Maps link, and service contacts when available.
- UI does not claim that a WhatsApp message was sent.

### Phase 7 — Optional Automatic WhatsApp / Native Android Calling

Tasks:
- Confirm approved business account and WhatsApp template.
- Confirm message category, opt-in rules, and current pricing before enabling.
- Implement provider webhooks and status mapping.
- Add environment feature flag and admin controls.
- If Android direct call is requested, review permissions, OS restrictions, Play policy, and explicit patient consent; keep 112 as a dialer action.

Definition of done:
- Feature is disabled by default until credentials and compliance review are complete.
- Cost/usage is visible to project administrators.
- Provider failures fall back to FCM and the manual actions.

### Phase 8 — Security, Accessibility, and Release

Tasks:
- Perform authorization and share-token threat review.
- Run security tests for IDOR, token leakage, replay, and duplicate notifications.
- Test GPS permission denied, stale location, and device offline.
- Test FCM with actual test devices and permission settings.
- Test Google API quota/invalid-key/timeout cases.
- Test ambulance directory staleness.
- Review screen-reader and keyboard accessibility.
- Add operational dashboards and incident runbook.
- Conduct a supervised demo using test users and non-emergency test content.

Definition of done:
- All release checklist items pass.
- Product copy is honest about provider delivery and emergency limitations.
- No real emergency services are accidentally contacted during testing.

---

# Part H — Testing Strategy

## 27. Test Matrix

### 27.1 Unit tests

- Phone normalization and validation.
- Consent validation.
- Google Maps URL builder.
- WhatsApp Click-to-Chat URL builder.
- Location quality classification.
- Event state transitions.
- Notification deduplication key generation.
- Ambulance service-area matching.
- Share-token generation, hashing, expiry, and revocation.

### 27.2 Integration tests

- Create emergency profile.
- Activate SOS with location.
- Activate SOS without location.
- Duplicate idempotency key.
- Google Geocoding success and error.
- Google Places success, quota error, and missing phone field.
- FCM accepted, invalid token, transient error, and permanent failure.
- Cancellation triggers helper update where available.
- Helper link authorization and expiry.
- Ambulance directory query returns only eligible contacts.

### 27.3 End-to-end tests

Use dedicated test accounts and test devices:

1. Patient saves a helper.
2. Helper registers Medicare and enables notifications.
3. Patient activates test SOS.
4. Backend stores event.
5. Helper receives FCM test notification.
6. Helper opens protected event details.
7. Helper views Google Maps location.
8. Patient opens helper dialer action.
9. Patient opens pre-filled WhatsApp link and manually sends only during controlled test.
10. Patient cancels the test event.

### 27.4 Failure scenario tests

- Location permission denied.
- Location services disabled.
- Location timeout.
- Approximate location only.
- Network loss before event submission.
- Network loss after event submission.
- Backend timeout.
- Google API quota exhausted.
- Google key invalid.
- FCM notifications disabled on helper device.
- FCM token expired.
- Helper has no Medicare installation.
- Share token expired or revoked.
- Ambulance phone number outdated.
- Repeated SOS button presses.
- Patient cancels after push is queued.

### 27.5 Manual acceptance checklist

- [ ] SOS is obvious and usable with one hand.
- [ ] SOS event is saved before third-party lookups.
- [ ] Helper receives FCM only when their device is registered and notifications are enabled.
- [ ] A helper without an app registration is not described as notified.
- [ ] Location shows exact capture time and accuracy.
- [ ] Google Maps URL opens the correct coordinate.
- [ ] Hospital list is clearly sourced and does not claim capacity.
- [ ] Ambulance providers are verified and timestamped.
- [ ] 112 dialer action remains available under failure conditions.
- [ ] WhatsApp Click-to-Chat says the user must press Send.
- [ ] No public link exposes emergency data after expiry/revocation.
- [ ] Event logs do not expose secrets or unnecessary precise location.

---

# Part I — Operations, Configuration, and Cost Controls

## 28. Environment Variables

Use the existing project configuration loader and validation. Example names:

```env
# Emergency feature
EMERGENCY_FEATURE_ENABLED=true
EMERGENCY_DEFAULT_HOSPITAL_RADIUS_METERS=5000
EMERGENCY_MAX_HOSPITAL_RESULTS=5
EMERGENCY_SHARE_TOKEN_TTL_MINUTES=240
EMERGENCY_LOCATION_ACCURACY_WARNING_METERS=500

# Google Maps Platform (server-side key, restrict to required APIs)
GOOGLE_MAPS_SERVER_API_KEY=
GOOGLE_GEOCODING_ENABLED=true
GOOGLE_PLACES_ENABLED=true

# Firebase Cloud Messaging (server-side credentials)
FCM_ENABLED=true
FCM_PROJECT_ID=
GOOGLE_APPLICATION_CREDENTIALS=
# Prefer workload identity/secret manager in production where available.

# Web push public configuration (safe to expose only as public Firebase config)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=
NEXT_PUBLIC_FIREBASE_VAPID_KEY=

# Optional WhatsApp Cloud API; disabled by default
WHATSAPP_ENABLED=false
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_WEBHOOK_VERIFY_TOKEN=
WHATSAPP_EMERGENCY_TEMPLATE_NAME=
WHATSAPP_API_VERSION=
```

Do not commit `.env` files or service-account JSON files. Add placeholders to `.env.example`, never real values. Validate required variables at server startup and fail safely if an optional provider is not configured.

## 29. Cost-Control Plan

### 29.1 Keep the MVP free-first

- Use FCM for automatic in-app/PWA push notification.
- Use Google Maps URLs for map opening/sharing; no map SDK required just to open a coordinate link.
- Use Google Geocoding and Places only when required, subject to current free usage caps and budget controls.
- Store and verify ambulance phone contacts in Medicare's directory.
- Use phone dialer links instead of a paid telephony API.
- Use `wa.me` only as a manual-send WhatsApp fallback.

### 29.2 Google Maps cost control

- Check the current India pricing table before release and periodically afterward.
- Google currently lists monthly free usage thresholds that differ by SKU tier; eligible India Essentials SKUs have a higher threshold than Pro or Enterprise SKUs.
- Keep field masks minimal.
- Phone-number fields for Places can trigger Enterprise-level SKUs; use the Medicare verified directory when the budget cannot support those fields.
- Set daily request limits where available and application-side per-user rate limits.
- Add billing alerts and a hard feature flag to disable non-essential lookups if cost limits are reached.

### 29.3 FCM cost control

Firebase lists Cloud Messaging as a no-cost product. Hosting, database, compute, monitoring, mobile data, and other Firebase products may still have separate costs.

### 29.4 WhatsApp and telephony costs

- Cloud API pricing is based on current Meta rules, recipient market, message category, and the applicable rate card.
- Automated server-originated voice calls generally require a paid telephony provider.
- Verify current provider prices before enabling either integration. Do not hard-code rates into the product requirements.

## 30. Operational Monitoring

Track metrics without exposing patient details:

- Number of SOS events created.
- SOS event creation latency.
- Location capture success/failure rate.
- Percentage of events with location accuracy under configured threshold.
- Google Geocoding and Places latency/error/quota counts.
- FCM requests accepted/failed and invalid token counts.
- Number of helper accounts with no registered push device.
- WhatsApp send result if optional integration is active.
- Ambulance directory stale-record count.
- Share-link opened/expired/revoked counts.

Alerts:
- Sudden increase in SOS API failure rate.
- Repeated FCM credential/configuration failures.
- Google Maps quota exhaustion.
- Stale ambulance provider data.
- Unusual volume of SOS events from one account/device (possible abuse or accidental activation).

Never use patient coordinates or phone numbers as metric labels.

---

# Part J — Release Checklist and Product Decisions

## 31. Release Checklist

### Product
- [ ] Feature scope matches this PRD.
- [ ] Free-first limitations are clearly disclosed.
- [ ] SOS text, status copy, and fallbacks are reviewed.
- [ ] No false claims of dispatch, delivery, or call connection.

### Technical
- [ ] Current architecture and repository conventions reused.
- [ ] Database migrations reviewed and reversible where possible.
- [ ] API validation and authorization tests pass.
- [ ] Google API keys restricted and quotas configured.
- [ ] FCM server credentials protected.
- [ ] Feature flags work when provider credentials are missing.
- [ ] Notifications are idempotent and bounded-retry.

### Privacy and security
- [ ] Helper consent stored.
- [ ] Patient location sharing explained.
- [ ] Share tokens are random, hashed, expiring, and revocable.
- [ ] Logs contain no API secrets or unnecessary precise location.
- [ ] Admin directory operations are audited.
- [ ] Data retention policy approved.

### Testing and operations
- [ ] Real-device push test completed.
- [ ] Permission-denied and offline tests completed.
- [ ] 112 dialer fallback tested without placing an actual emergency call.
- [ ] Google quota and failure fallback tested.
- [ ] Emergency dashboard and runbook prepared.
- [ ] All demo flows use test contacts and test event labels.

## 32. Product Decisions to Confirm Before Production

These are the only decisions that materially change the architecture:

1. **Platform:** Is Medicare AI web-only, PWA, or does it already have a native Android app? The MVP in this document supports web/PWA. Native Android is required for more direct integration with Android calling and location capabilities.
2. **Helper registration:** Must the helper install/register Medicare to receive free automatic FCM alerts? Recommended answer: yes for the free automatic channel.
3. **WhatsApp:** Is paid official Cloud API delivery allowed later? Recommended answer: optional, disabled by default; FCM is the free automatic primary channel.
4. **Hospital phone numbers:** Should Medicare pay for Google Places phone-number fields when needed, or rely on a separately verified hospital/ambulance directory? Recommended answer: use the curated directory for dependable phone numbers and Google Places for discovery/location.
5. **Helper access:** Should helpers sign into Medicare, or should the alert use a secure time-limited emergency link? Recommended answer: support both, with expiring/revocable share links and audit logs.

---

# Part K — Reference Documentation

The following are primary technical references. Re-check provider terms, pricing, field tiers, SDK behaviour, and Android policies immediately before production release because these can change.

## Google Maps Platform

- [Google Maps Platform India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india)
- [Google Maps Platform India pricing FAQ and free usage thresholds](https://developers.google.com/maps/billing-and-pricing/india)
- [Places API (New) Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search)
- [Places API (New) Place Details](https://developers.google.com/maps/documentation/places/web-service/place-details)
- [Places API field masks and field-to-SKU mapping](https://developers.google.com/maps/documentation/places/web-service/data-fields)
- [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)
- [Geocoding API](https://developers.google.com/maps/documentation/geocoding/overview)

## Firebase Cloud Messaging

- [Firebase pricing — Cloud Messaging no-cost product](https://firebase.google.com/pricing)
- [FCM server environment and Admin SDK](https://firebase.google.com/docs/cloud-messaging/server-environment)
- [Send messages using FCM HTTP v1](https://firebase.google.com/docs/cloud-messaging/send/v1-api)
- [FCM web app setup](https://firebase.google.com/docs/cloud-messaging/web/get-started)
- [Receive FCM messages in web apps](https://firebase.google.com/docs/cloud-messaging/web/receive-messages)
- [FCM Android setup and notification permission](https://firebase.google.com/docs/cloud-messaging/android/get-started)

## Location and Android calling

- [Browser Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API)
- [Android location permissions](https://developer.android.com/develop/sensors-and-location/location/permissions)
- [Android background location guidance](https://developer.android.com/develop/sensors-and-location/location/permissions/background)
- [Android common intents — phone calls](https://developer.android.com/guide/components/intents-common)
- [Android Intent reference — ACTION_CALL restrictions](https://developer.android.com/reference/android/content/Intent)

## WhatsApp and India emergency services

- [WhatsApp Business Platform documentation](https://developers.facebook.com/docs/whatsapp/)
- [WhatsApp Business Platform pricing](https://developers.facebook.com/docs/whatsapp/pricing)
- [India Emergency Response Support System — 112](https://112.gov.in/)

---

# Final Implementation Summary

The recommended Medicare AI Emergency Intelligence MVP is:

1. Patient stores their own contact details and one consent-confirmed helper contact.
2. Patient presses SOS.
3. Medicare creates an emergency event immediately and captures a one-time GPS location with accuracy and timestamp.
4. Medicare sends an automatic FCM push notification to the helper's registered Medicare app/PWA device.
5. Medicare independently resolves the address using Google Geocoding and finds nearby hospitals using Google Places API (New).
6. Medicare displays verified ambulance contacts from its own database.
7. Patient and helper can open the location and hospitals in Google Maps.
8. Patient can open the dialer for the helper or 112.
9. Patient can open a pre-filled WhatsApp alert, but must manually press Send unless the paid official WhatsApp Cloud API integration has been enabled.
10. Medicare tracks event and notification states accurately, protects location data, and provides fallbacks when any external service fails.

**Core architecture decision:** Make FCM + Google Maps Platform + the Medicare-managed ambulance directory the free-first MVP. Keep WhatsApp Cloud API, paid automated calling, and continuous background location as optional later integrations. Never depend on any one third-party provider for the patient's ability to access 112 or the helper's phone number.
