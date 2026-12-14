# Medicare AI — Emergency SOS Intelligence

**Document type:** PRD + UX/UI Design + Architecture + Working Flow + Implementation Phases  
**Status:** Implementation specification for OpenHands  
**Primary integration:** Twilio Programmable SMS  
**Target application:** Existing Medicare AI monorepo  

---

## 0. Instructions for OpenHands — read before changing code

Implement this feature in the **existing Medicare AI repository**, not as a separate demo application.

1. Inspect the repository first. Confirm the actual app paths, NestJS module conventions, authentication and authorization patterns, database/ORM, migrations, Redis/BullMQ setup, environment validation, logging, and existing user/profile/location components. The architecture described below is the intended fit based on the project documentation; adapt names and paths to the real repository rather than blindly creating duplicate infrastructure.
2. Preserve existing functionality, styling conventions, design tokens, authentication, API versioning, and shared components. Do not replace existing modules or make broad unrelated refactors.
3. Use the existing **Next.js web frontend** and **NestJS API**. Keep Twilio calls in the backend only. Do not expose `TWILIO_AUTH_TOKEN`, `TWILIO_ACCOUNT_SID`, or any provider secret to browser code.
4. Use the project's existing PostgreSQL and Redis/BullMQ infrastructure if present. Do not introduce a second database, queue, or authentication system.
5. **Do not use Firebase. Do not use OpenStreetMap.** For maps, use Google Maps URLs and, only when configured, Google Places/Geocoding APIs. Do not invent a hospital, phone number, address, opening status, or rating.
6. The feature is activated by an authenticated user explicitly pressing SOS. Do not claim that a web app can silently detect every emergency or automatically place a phone call in the background. Browser location requires user permission. Give the user a direct phone action for emergency services.
7. **Twilio spending protection is mandatory.** Use the cost-control requirements in Section 8. During development, all automated tests must mock Twilio. Keep dry-run enabled by default. A real SMS test must be deliberately enabled, sent only to an allowlisted verified test recipient, and limited to **3 real SMS messages per calendar day across the whole development environment**, with **no more than 1 SMS per SOS event**. Do not send test messages in loops, bulk tests, seed scripts, CI, browser tests, or repeated health checks.
8. Do not send SMS automatically just because a user opens the page, logs in, refreshes, changes their profile, or visits the SOS screen. Send only after a valid SOS action.
9. Do not automatically retry an ambiguous Twilio timeout. First reconcile the send attempt using its stored state and any available Twilio Message SID/status. A blind retry can charge twice and send duplicate emergency alerts.
10. Never commit `.env`, credentials, service-account files, real phone numbers, or live emergency payloads. Preserve existing secret values and `.env` entries; add only missing non-secret configuration keys to `.env.example`.
11. Implement tests and report: files changed, migrations created, environment variables required, commands run, test results, and any provider/account restriction that prevents a live test. Never claim that an SMS was delivered merely because Twilio accepted the API request.

### Required development defaults

Use these safe defaults (map them to the repository's actual environment configuration approach):

```env
# Keep the existing SID, Auth Token and sender number in the backend .env only.
TWILIO_ENABLED=true
TWILIO_TEST_MODE=true
TWILIO_DRY_RUN=true
TWILIO_TEST_MAX_MESSAGES_PER_DAY=3
TWILIO_TEST_MAX_MESSAGES_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=+91XXXXXXXXXX
TWILIO_MAX_SEGMENTS_PER_MESSAGE=1
```

- `TWILIO_DRY_RUN=true`: create and display a simulated send result; do not call Twilio.
- After mock/dry-run checks pass, a developer may deliberately set `TWILIO_DRY_RUN=false` for a single controlled real test. `TWILIO_TEST_MODE` must remain `true`, the destination must match `TWILIO_TEST_ALLOWED_RECIPIENTS`, and the global daily counter must still enforce the three-message cap.
- Never silently turn test mode off. Never infer that a production account is available just because credentials exist.
- In test mode, if no allowlist is configured, reject real sends. Do not fall back to sending to the user's saved helper number.
- Production mode must require a deliberate deployment configuration change and a documented approval/review; do not make it the default during this task.

---

## 1. Product summary

Emergency SOS helps a signed-in Medicare AI user alert their pre-registered helper when they need urgent assistance. After the user activates SOS, the application obtains the best available location from the browser (with permission), creates a secure emergency page, and asks the NestJS backend to send **one concise SMS** through Twilio to the user's saved helper.

The helper's message contains an urgent notification and a full, secure link. The emergency page can show the user's name, a callback number, the captured location and timestamp, a Google Maps location link, verified nearby hospital details when available, and emergency call actions. The patient also sees immediate call actions, especially **112**.

The system must remain useful when location access, the map provider, the network, the queue, or SMS delivery fails. SMS is an alerting channel, not a guarantee of rescue or delivery.

### Product principles

- Fast, explicit, consent-based activation.
- Send at most one helper SMS for one SOS event.
- Real-time location only when permission is granted; never fabricate a location.
- Privacy by default: public-facing emergency data is protected by an unguessable, expiring token.
- Clear delivery states: queued, accepted by Twilio, delivered, undelivered, or failed.
- No fake data and no misleading “delivered” success state.
- Cost-controlled development and production safeguards.

### Scope

**In scope**
- Emergency contact setup and validation.
- SOS activation and browser geolocation capture.
- Secure SOS event and emergency-details page.
- One Twilio SMS to the registered helper.
- Twilio message-status webhook.
- Google Maps link generation from coordinates.
- Optional nearby hospital lookup using Google Places when configured.
- 112 emergency call action and helper call action.
- Audit trail, idempotency, rate limits, and SMS budget limits.

**Not in scope for the first release**
- Automatic emergency detection from sensors, wearables, or background monitoring.
- Automatically placing a call from a browser without the user tapping a call control.
- WhatsApp messaging, bulk alerts, or sending alerts to a large contact list.
- Medical diagnosis, triage, or a guarantee that a hospital is open or can receive the patient.
- Automatic ambulance dispatch. The application can provide the official emergency call action, not dispatch an ambulance itself.

---

## 2. Users and prerequisites

### Patient
- Must be authenticated.
- Must have a verified phone/callback number in their profile.
- Must add and verify one helper contact before using SMS SOS.
- Must explicitly consent to sharing emergency details and location with that helper.
- Should be able to activate SOS even if location permission is denied or a map provider is unavailable.

### Helper
- Is selected and registered by the patient.
- Has consented to receive emergency alerts (record the patient's confirmation and the helper-contact verification process).
- Receives one SMS per SOS event and opens the secure link.

### Account / deployment prerequisites
- Twilio account with a sender that is enabled for SMS.
- India destination permission enabled in Twilio Console, where applicable.
- During trial, the recipient must be verified with Twilio. Trial messaging may impose additional restrictions on account geography, content, sender, and available units; confirm the live account's current Console state and documentation before testing.
- Production use to Indian mobile numbers must follow the route and compliance requirements that Twilio confirms for the account. Do not assume that a trial route is suitable for production or that an international route is a compliance workaround.
- A public HTTPS backend URL is needed for Twilio status callbacks.
- Optional Google Places API key, with API restrictions and billing/quota controls, for hospital search. Google Maps deep links can work without a Maps API key.

---

## 3. Functional requirements (PRD)

### FR-01 — Emergency contact settings
The profile/settings page must allow the patient to add or update:
- Helper's display name.
- Helper's phone number in E.164 format (for India, normally `+91` followed by the 10-digit mobile number).
- Relationship (optional).
- Verification state and verification time, according to the verification method implemented.
- Explicit consent to send emergency alerts and share the SOS page/location.

Do not allow the patient to activate SMS SOS as “ready” until a valid helper number is present. If the helper has not been verified, show a clear setup warning and a direct call-to-112 action remains available.

### FR-02 — SOS activation
- Show a clearly identifiable Emergency SOS control in the authenticated patient experience and make it usable on mobile and desktop.
- Prevent accidental activation using an accessible confirmation step (for example, a confirmation dialog with “Send SOS now”). Do not bury confirmation behind unnecessary multi-page steps.
- On confirmation, immediately create a client request with a unique idempotency key.
- Request browser geolocation with high accuracy and a bounded timeout. Capture latitude, longitude, accuracy in metres, and capture timestamp.
- If location is denied or unavailable, continue SOS creation with `locationStatus=unavailable`; do not block the alert or substitute an old/guessed coordinate.
- Show the emergency call actions immediately. The user should not have to wait for SMS or hospital search before seeing the 112 action.

### FR-03 — SOS record
Persist an SOS event with:
- Unique event ID.
- Authenticated patient ID.
- Helper contact ID and a snapshot of the destination phone at activation time (access restricted).
- Created/activated timestamp.
- Latitude, longitude, accuracy, and location timestamp if available.
- Location status (`captured`, `denied`, `timeout`, `unavailable`).
- Secure token hash and expiry timestamp.
- SMS status and Twilio Message SID, if any.
- Request idempotency key.
- Audit metadata (without storing unnecessary sensitive data in logs).

### FR-04 — Secure emergency page
Create a secure page URL using a cryptographically random token with at least 128 bits of entropy. Store only a hash of the token. The route must:
- Validate the token hash and expiry.
- Return only the minimum emergency information needed by the helper.
- Avoid search-engine indexing (`noindex`, `no-store` where appropriate).
- Avoid exposing patient records, medical documents, prescriptions, or full profile data.
- Use HTTPS only.
- Expire after a configurable short period (default 2 hours; configurable within a safe limit).
- Be revocable when the SOS is closed/cancelled or the user/admin invalidates it.
- Apply request throttling and avoid putting raw tokens or PII in application logs or analytics.

The page should show:
- “Emergency alert for [patient display name]”.
- Patient callback number with a tap-to-call action, if the patient has consented to share it.
- Location status and “Location captured at [time] ± [accuracy] m” when available.
- A Google Maps link using the captured coordinates.
- Nearby hospitals only when returned by a real provider response and validated sufficiently for display.
- Hospital name, address, phone, distance, rating, and opening status only when each value is actually provided by the provider and its meaning is clear. If no data is available, say so.
- Buttons to call the hospital (if a verified phone is available), open it in Google Maps, and call 112.
- A visible note: “This page is shared for emergency assistance. Call 112 for emergency response in India.”

### FR-05 — Twilio SMS
- Send one SMS to the one saved helper contact for a successfully created SOS event.
- Never send SMS on page load or on polling/status refresh.
- Keep the message concise and plain-text to reduce multipart segments.
- Use the full HTTPS emergency URL on the application's own domain. Do not use public URL shorteners.
- Use Twilio's Node SDK from the NestJS backend.
- Store the Message SID, initial API result, and status.
- Configure a status callback URL and validate Twilio webhook signatures.
- A successful `messages.create` response means the request was accepted by Twilio, **not** that the handset received it.

Suggested concise message template (keep it one-segment where practical and verify actual encoding/segment count):

```text
MEDICARE AI SOS: [Patient] needs help. Location/details: https://your-domain.example/e/[secure-token]. Call them now. If urgent, call 112.
```

Do not include diagnosis, full address, medical records, or other sensitive details in the SMS body. Put only the minimum necessary data behind the secure link.

### FR-06 — Delivery state and user feedback
Use precise states:
- `not_configured`
- `dry_run`
- `blocked_by_test_limit`
- `queued`
- `accepted_by_twilio`
- `sent`
- `delivered`
- `undelivered`
- `failed`
- `unknown`

Map Twilio callback values to internal states carefully. Keep the original provider status for debugging. Show the patient “Alert request accepted by SMS provider” while status is pending; show “Delivered” only when Twilio reports delivered. If delivery fails, show a clear fallback: call the helper directly and call 112 if required.

### FR-07 — Emergency call actions
- Display `tel:112` as a direct user-initiated call action.
- Display a `tel:` link for the registered helper.
- On desktop devices without telephony, explain that the device may not support direct calling and display the number for manual dialing.
- Do not attempt to initiate a call without a user gesture.
- Use India's official 112 emergency helpline as the default national emergency call action. Do not hardcode other regional ambulance numbers unless validated for that region and kept current.

### FR-08 — Nearby hospitals
- Use Google Places Nearby Search/Place Details only when an appropriately restricted key and API quota are configured.
- Search around the captured coordinates, not a guessed city centroid.
- Retrieve only needed fields and respect Google's current API requirements and billing.
- Use Google Maps URLs for “Open in Maps” and directions.
- If the provider is unavailable, show “Nearby hospital information is temporarily unavailable” and keep the location map link and 112 action available.
- Never use OpenStreetMap for this feature.
- Never fabricate rating, phone, open/closed status, hours, distance, or hospital listings.

### FR-09 — SOS status and cancellation
- The patient can see recent SOS events and their states.
- Allow the patient to close an event after they are safe; closing revokes the emergency page token.
- Closing an SOS does not unsend an SMS already delivered.
- Do not add an automated “cancel SMS” claim. If the alert has already been delivered, the patient may optionally send a separate closure notification only after a deliberate action and subject to an explicit additional SMS budget. Do not implement this second SMS in the first version.

### FR-10 — Audit and observability
Record security-relevant events such as SOS created, SMS send allowed/blocked, Twilio API accepted/rejected, status callback received, secure page accessed, and SOS closed. Redact tokens, full phone numbers, message bodies, coordinates, credentials, and medical data from general logs. Use role-checked access for administrative inspection.

---

## 4. UX / UI design

Follow the existing Medicare AI design system and components. Maintain the existing palette where applicable: navy `#17324d`, teal `#137c74`, page background `#f5f8fa`, white surfaces, border `#dce6ec`, primary text `#203040`, muted text `#607080`. Do not invent a visually unrelated design system.

### 4.1 Patient dashboard
- Place a clearly visible red/emergency-styled SOS action in an appropriate high-visibility location without making it easy to tap accidentally.
- Label it **Emergency SOS**.
- Add a short helper line: “Alert your emergency contact and share your current location.”
- Show setup state: “Emergency contact ready” or “Add an emergency contact”.
- Keep a visible “Call 112” action near the SOS control.

### 4.2 First-time setup
A short setup flow should collect the helper name and phone, obtain verification if supported by the chosen verification method, and obtain consent. Explain exactly what the helper receives: the patient's name, callback number if consented, live SOS location captured at activation, timestamp, and secure emergency link. Do not imply continuous tracking.

### 4.3 SOS confirmation dialog
Display:
- “Send an emergency alert to [helper name]?”
- “Your current location will be shared if you allow location access.”
- “One SMS will be sent to your registered helper.”
- Primary action: “Send SOS now”.
- Secondary action: “Cancel”.
- A separate direct action: “Call 112”.

If location permission is denied, do not loop permission prompts. Continue with location unavailable and tell the user that the helper will not receive a map position.

### 4.4 Active SOS screen
Display a simple status timeline:
1. SOS request created.
2. Location captured / unavailable.
3. Emergency page created.
4. SMS queued / accepted / delivered / failed.

Show the secure page link and a “Copy link” action for the patient, plus buttons “Call helper” and “Call 112”. Make clear that SMS delivery can take time and is not guaranteed.

### 4.5 Helper emergency page
Mobile-first, fast-loading, high-contrast layout. Put the most actionable information first:
1. Emergency alert heading and capture time.
2. Large “Call patient” and “Call 112” actions.
3. Location + “Open in Google Maps”.
4. Nearby hospital cards if real data exists.
5. Clear provider-data freshness and unavailable states.

Do not put a medical diagnosis or risk score on the page.

### 4.6 Error and fallback states
- Location denied: SOS proceeds; map position is marked unavailable.
- Twilio disabled or test cap reached: SOS record and secure page still exist; show “SMS not sent” and direct call fallback.
- Twilio accepted, not delivered yet: show “SMS accepted; delivery pending”.
- Twilio failed/undelivered: show failure and call fallback.
- Google Places unavailable: keep location link and call actions.
- No helper configured: direct 112 action remains available; direct patient-to-helper call is unavailable until configured.

---

## 5. Technical architecture

### 5.1 Fit with the existing Medicare AI stack

```text
Next.js Web App (apps/web)
  ├─ Emergency SOS UI
  ├─ Browser Geolocation API (permission-based)
  ├─ Secure helper emergency page
  └─ Calls authenticated NestJS endpoints

NestJS API (apps/api)
  ├─ EmergencyModule / EmergencyController
  ├─ EmergencyService (authorization, validation, orchestration)
  ├─ EmergencyContactService
  ├─ SecureEmergencyLinkService
  ├─ TwilioSmsService (server-side only)
  ├─ TwilioStatusWebhookController
  ├─ HospitalLookupService (Google provider adapter, optional)
  └─ BullMQ worker / transactional outbox (reuse existing infrastructure)

PostgreSQL
  ├─ emergency_contacts
  ├─ emergency_sos_events
  ├─ emergency_sms_attempts
  └─ emergency_audit_events

Redis / BullMQ (if already present)
  ├─ high-priority SOS SMS job
  ├─ rate-limit counters / locks
  └─ job deduplication

External providers
  ├─ Twilio Programmable Messaging (SMS)
  └─ Google Places / Geocoding (optional; only when configured)
```

Use the exact package/module names that match the checked-out repository. The frontend must never call Twilio directly.

### 5.2 API design
Use the existing API version prefix (the project has used `/v1`; verify before implementation).

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| `GET` | `/v1/emergency/contact` | Read current user's helper setup | Required |
| `PUT` | `/v1/emergency/contact` | Create/update helper and consent | Required |
| `POST` | `/v1/emergency/sos` | Create SOS and request one helper SMS | Required |
| `GET` | `/v1/emergency/sos/:id` | Read own SOS state | Required; owner only |
| `POST` | `/v1/emergency/sos/:id/close` | Close SOS and revoke secure link | Required; owner only |
| `GET` | `/e/:token` | Read minimal emergency details | Secure token; no normal login |
| `POST` | `/v1/webhooks/twilio/message-status` | Receive SMS status updates | Twilio signature validation |

#### `POST /v1/emergency/sos` request

```json
{
  "idempotencyKey": "client-generated-uuid",
  "location": {
    "latitude": 18.5204,
    "longitude": 73.8567,
    "accuracyMeters": 25,
    "capturedAt": "2026-12-14T09:00:00.000Z"
  }
}
```

`location` may be `null` when unavailable. Validate coordinate ranges, timestamp skew, accuracy, body size, authenticated ownership, and contact readiness. Never trust a patient ID or helper destination sent by the frontend; derive them from the authenticated user and saved contact on the server.

#### Example response

```json
{
  "sosId": "server-generated-id",
  "status": "created",
  "locationStatus": "captured",
  "emergencyUrl": "https://your-domain.example/e/unguessable-token",
  "sms": {
    "status": "queued",
    "message": "SMS queued for the registered emergency contact"
  },
  "emergencyNumber": "112"
}
```

Do not return Twilio credentials, raw provider errors, or the helper's full phone number to the browser.

### 5.3 Database model (adapt to existing ORM)

**`emergency_contacts`**
- `id` (UUID, primary key)
- `user_id` (foreign key)
- `name`
- `phone_e164` (encrypted at rest where the existing project supports field encryption; otherwise protected by DB access controls)
- `is_verified`
- `consent_to_emergency_alerts`
- `consent_recorded_at`
- `created_at`, `updated_at`

**`emergency_sos_events`**
- `id` (UUID, primary key)
- `user_id` (foreign key)
- `emergency_contact_id` (foreign key)
- `helper_phone_snapshot` (protected; needed to preserve the destination at activation)
- `idempotency_key` (unique per user)
- `status`
- `location_status`
- `latitude`, `longitude`, `accuracy_meters`, `location_captured_at` (nullable)
- `secure_token_hash` (unique)
- `secure_token_expires_at`
- `closed_at`
- `created_at`, `updated_at`

**`emergency_sms_attempts`**
- `id` (UUID, primary key)
- `sos_event_id` (foreign key; enforce one initial SMS attempt per SOS)
- `provider` (e.g. `twilio`)
- `provider_message_sid` (nullable, unique when present)
- `status`
- `to_phone_masked` (never log the raw number)
- `segments` (when known)
- `provider_error_code` (nullable)
- `requested_at`, `accepted_at`, `delivered_at`, `failed_at`
- `created_at`, `updated_at`

**`emergency_audit_events`**
- `id`, `sos_event_id`, `actor_user_id` (nullable for provider webhook), `event_type`, minimal redacted metadata, `created_at`

Add migrations and indexes for user history, SOS status, token hash, token expiry, idempotency key, and provider SID. Use transactions for SOS creation and outbox/job creation when supported.

### 5.4 Job processing
- API validates the request and creates the SOS event.
- Use a transactional outbox or the repository's established reliable queue pattern so the SOS event and SMS work item cannot drift apart.
- Queue one high-priority SMS job with a unique job ID based on the SOS event ID.
- The worker rechecks event state, helper consent/verification, test allowlist, global test budget, per-event send count, and expiry before calling Twilio.
- Persist the send attempt before/around the provider call using a state model that prevents duplicate sends.
- Do not retry an ambiguous timeout blindly. Retry only errors known to have occurred before Twilio accepted the create request, and retain the one-SMS-per-SOS invariant.
- The frontend polls or subscribes using the existing repository pattern to show state updates. Polling must never trigger another send.

### 5.5 Twilio service
- Install/use the maintained `twilio` Node package if it is not already present.
- Create a singleton/injectable service using backend environment variables.
- Use `client.messages.create({ to, from, body, statusCallback })` or the Messaging Service SID approach if already configured.
- Do not hardcode a live sender in source.
- Validate the destination in E.164 format.
- Add request timeouts and classify provider errors. Do not expose raw provider responses to the client.
- Validate `X-Twilio-Signature` for status callback requests using the official SDK validation helper and the exact externally visible callback URL.
- Persist `MessageSid` and provider status. A callback can arrive before the worker has finished updating its local record, so update by Message SID and handle out-of-order/duplicate callbacks safely.

### 5.6 Hospital provider adapter
Create a provider interface such as `HospitalLookupProvider` so the application is not coupled to one vendor. First provider may be Google Places:
- Only call it when API key is configured and quota allows it.
- Use a server-side restricted key and minimal field masks.
- Cache only according to the provider's permitted rules.
- Label data with the provider's returned timestamp/availability where possible.
- Return an explicit unavailable result if lookup fails.

Do not make the SOS send wait for Places. Start hospital lookup in parallel or load it on the secure page, with a short timeout. SOS creation and Twilio notification take priority.

---

## 6. Complete working flow

### 6.1 One-time setup
1. Patient opens Profile → Emergency Contact.
2. Patient enters helper name and phone number.
3. Backend validates and saves the contact.
4. Patient completes the verification method supported by the project/provider. In Twilio trial mode, only Twilio-verified recipients can be sent messages; this provider verification is separate from the application's own contact verification.
5. Patient confirms consent to alert the helper and share emergency-page information when SOS is activated.
6. UI displays “Emergency contact ready”.

### 6.2 SOS activation — normal path
1. Patient taps **Emergency SOS**.
2. UI opens confirmation and explains that one SMS will go to the saved helper and location will be shared if permission is granted.
3. Patient confirms “Send SOS now”.
4. Browser requests current position through the Geolocation API over HTTPS. It collects coordinates, accuracy, and timestamp. If permission is denied or times out, it continues without location.
5. Frontend sends `POST /v1/emergency/sos` with the idempotency key and location (or `null`).
6. NestJS authenticates the user, loads the saved helper contact from the database, checks consent and readiness, validates location, applies rate/idempotency controls, and creates the SOS record.
7. Backend generates a cryptographically random secure token, stores only its hash, and constructs the HTTPS emergency URL.
8. Backend writes one SMS work item to the reliable queue/outbox.
9. Worker verifies the event has not already been sent, applies Twilio test/budget protections, and sends one SMS via Twilio when permitted.
10. Backend stores the Twilio Message SID and initial provider status.
11. Twilio sends status callbacks; backend validates the signature and updates the delivery state.
12. Patient's screen shows the SOS state and direct actions to call the helper or 112. The helper opens the secure link and sees the available emergency details.
13. Optional Google Places lookup loads nearby verified hospital data. If unavailable, the page still shows the location link and call actions.

### 6.3 SOS activation — location unavailable
1. Patient confirms SOS.
2. Browser location permission is denied, times out, or cannot determine location.
3. Backend creates the SOS with `locationStatus` set accurately and creates the secure page.
4. One SMS may still be sent, but it must not claim that the location is included.
5. Patient sees “Location unavailable — call your helper or 112 and describe your location.”

### 6.4 SMS unavailable or budget blocked
1. Backend creates the SOS and secure page regardless of SMS availability.
2. Twilio service is disabled, dry-run is enabled, test allowlist fails, or daily test budget is exhausted.
3. SMS status becomes `dry_run` or `blocked_by_test_limit` / `not_configured` as applicable.
4. Patient sees that no real SMS was sent and receives direct call actions.
5. Do not silently switch to another SMS provider or send extra messages.

### 6.5 Helper opens emergency link
1. Helper opens the HTTPS URL from SMS.
2. Server hashes the presented token and matches a non-expired SOS record.
3. Server returns only the minimum fields allowed for the secure emergency page.
4. Page displays capture time and location accuracy, not a misleading “live tracking” label.
5. Helper can call the patient, call 112, open Google Maps, or call a hospital only if its number is supplied by a trusted provider.
6. Expired/revoked links show a neutral message and do not disclose patient details.

### 6.6 Sequence diagram

```mermaid
sequenceDiagram
    actor Patient
    participant Web as Next.js Web
    participant API as NestJS API
    participant DB as PostgreSQL
    participant Queue as BullMQ / Outbox
    participant Worker as SOS Worker
    participant Twilio
    participant Helper

    Patient->>Web: Tap SOS and confirm
    Web->>Web: Request browser location permission
    Web->>API: POST /v1/emergency/sos + idempotency key + location
    API->>DB: Validate user/contact; create SOS + token hash
    API->>DB: Persist one SMS outbox item
    API-->>Web: SOS ID + secure URL + queued state
    DB-->>Queue: Outbox dispatch
    Queue->>Worker: Process one SOS SMS job
    Worker->>DB: Recheck one-send and test budget limits
    alt dry run or test limit blocked
        Worker->>DB: Save dry-run / blocked status
    else real send allowed
        Worker->>Twilio: Create one SMS
        Twilio-->>Worker: Message SID + initial status
        Worker->>DB: Save SID + accepted status
        Twilio-->>API: Status callback
        API->>DB: Validate signature; update delivery state
        Twilio-->>Helper: SMS, subject to carrier delivery
    end
    Helper->>Web: Open secure emergency URL
    Web->>API: GET /e/:token
    API->>DB: Validate token and expiry
    API-->>Web: Minimal emergency details
```

---

## 7. Location, maps, and emergency information

### Browser location rules
- Use `navigator.geolocation.getCurrentPosition` from the authenticated SOS page.
- Require HTTPS (localhost is normally treated specially by browsers for development).
- Use high accuracy, a finite timeout (for example 10 seconds), and do not repeatedly prompt.
- Store the accuracy and timestamp. A coordinate with poor accuracy must be labelled as approximate.
- If the user has denied access, do not attempt to bypass the permission.
- Do not continue tracking after SOS activation in the first release.

### Google Maps URL
For coordinates, build a standard Google Maps URL on the backend or frontend using validated numeric coordinates, for example:

```text
https://www.google.com/maps/search/?api=1&query=18.5204%2C73.8567
```

A Maps URL does not establish that a hospital's information is correct. For directions use a supported Google Maps URL with the destination coordinates or place ID returned by the provider.

### Official emergency number
Use **112** as the default India-wide emergency-response call action. The Government of India's National Portal lists 112 as the integrated emergency response helpline. Verify official government information during production review and do not promise that the application itself has dispatched help.

---

## 8. Twilio cost controls — mandatory requirements

This is a critical part of the feature. The user has a limited Twilio trial balance. OpenHands must prioritize mock tests and never run uncontrolled live SMS tests.

### 8.1 Development/test policy

| Control | Required default | Behaviour |
|---|---:|---|
| Dry-run | `true` | No request reaches Twilio |
| Test mode | `true` | Strict allowlist and message caps enforced |
| Global real test SMS cap | `3 per calendar day` | Applies across all users, tests, and workers in the dev environment |
| SMS per SOS event | `1` | A unique SOS can never send multiple initial alerts |
| Allowed test recipients | Explicit allowlist | No real send to any other number |
| Maximum segments per test SMS | `1` | Reject/shorten message before sending if it exceeds the configured segment policy |
| Automated retries | No blind retry | Ambiguous provider outcomes are reconciled, not resent |
| CI/automated tests | Mock only | Zero real SMS in CI, unit, integration, browser, or seed tests |

The global daily limit must be atomic and shared across API instances and workers. Implement it in the existing database or Redis with an atomic operation; do not use an in-memory JavaScript counter that resets on server restart or differs across instances. Persist each budget reservation and send attempt for auditability.

### 8.2 Suggested environment configuration

Add missing keys to `.env.example`, not secrets. Keep actual credentials in the ignored backend `.env` file.

```env
# Provider credentials: use the exact existing names if the repo already defines them.
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=replace-with-secret
TWILIO_PHONE_NUMBER=+1XXXXXXXXXX
# Or configure TWILIO_MESSAGING_SERVICE_SID if the project uses a Messaging Service.

TWILIO_ENABLED=true
TWILIO_TEST_MODE=true
TWILIO_DRY_RUN=true
TWILIO_TEST_MAX_MESSAGES_PER_DAY=3
TWILIO_TEST_MAX_MESSAGES_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=+91XXXXXXXXXX
TWILIO_MAX_SEGMENTS_PER_MESSAGE=1
TWILIO_STATUS_CALLBACK_URL=https://your-public-api-domain.example/v1/webhooks/twilio/message-status

EMERGENCY_LINK_BASE_URL=https://your-public-web-domain.example
EMERGENCY_LINK_TTL_MINUTES=120

# Optional; only configure if Google Places is implemented and budgeted.
GOOGLE_MAPS_API_KEY=
```

Do not overwrite valid existing SID/token/phone values. The example values above are placeholders, not real credentials.

### 8.3 How a developer performs one controlled real test

1. Keep `TWILIO_TEST_MODE=true`.
2. Keep `TWILIO_TEST_MAX_MESSAGES_PER_DAY=3` and `TWILIO_TEST_MAX_MESSAGES_PER_SOS=1`.
3. Add only the developer's own verified test number to `TWILIO_TEST_ALLOWED_RECIPIENTS` (or another explicitly approved test recipient).
4. Run unit/integration tests with Twilio mocked and `TWILIO_DRY_RUN=true`.
5. After all mock checks pass, deliberately set `TWILIO_DRY_RUN=false` for the single smoke test.
6. Trigger exactly one SOS using the allowlisted test recipient. Do not test by repeatedly clicking SOS. Verify the Message SID and status in the app and Twilio Console.
7. Restore `TWILIO_DRY_RUN=true` immediately after the smoke test.
8. Confirm the daily counter and audit record show one real test message.

No automated script may toggle `TWILIO_DRY_RUN` or send real test SMS automatically.

### 8.4 Production safeguards
- Do not remove rate limits merely because the account has been upgraded.
- Add a configurable production budget/alert threshold based on current Twilio rates and account currency. Do not hardcode a price estimate from an old conversation.
- Keep one initial SMS per SOS event. Any additional recipient or closure message requires a separate product decision and budget.
- Monitor message segments, because long content or Unicode can create multiple billable segments. Prefer short plain text and a single-segment policy for tests.
- Use provider status to distinguish accepted, delivered, failed, and undelivered.
- Provide a kill switch (`TWILIO_ENABLED=false`) that blocks outbound SMS without blocking SOS record creation, the emergency page, or call actions.
- Show administrators the daily message count, blocked count, segment count where known, and provider errors, without revealing message body or full phone numbers.

### 8.5 Twilio trial and India-specific checks
Before a real test, verify the current account in Twilio Console rather than assuming credentials alone make delivery possible:
- Sender must support outbound SMS and the account must be permitted to send to India.
- Trial accounts generally restrict destinations to verified recipients; trial-specific messaging/content constraints can apply.
- Confirm the destination's country is enabled in SMS Geo Permissions.
- Confirm the exact India route and this emergency-alert use case with Twilio before production. Twilio documents separate international and domestic SMS routes for India; domestic route registration has DLT requirements. Do not misrepresent the route or use another route to evade telecom requirements.
- Check the live Console balance/usage and current pricing. The app-side three-message test cap is intentionally stricter than any provider-side trial allowance.

---

## 9. Security, privacy, and reliability

### Authentication and authorization
- Use existing Medicare AI authentication and ownership guards.
- A patient can only read/update their own helper contact and SOS events.
- Do not trust `userId`, helper phone, or recipient supplied by browser payloads.
- Secure public emergency pages are an intentional narrow exception to normal login; access is through an unguessable expiring token and returns only minimal approved fields.

### Token and data security
- Generate secure tokens with Node's cryptographic random generator.
- Store token hash only; compare hashes safely.
- Use short expiry and support revocation.
- Use HTTPS and appropriate cache headers.
- Do not include token, coordinates, phone numbers, or health data in logs, analytics, exception messages, or URLs sent to third-party analytics.
- Encrypt sensitive contact data at rest if the existing data layer supports it; otherwise restrict database access and document the limitation.
- Apply retention/deletion policies to location and SOS history.

### Abuse prevention
- Require authenticated user, configured helper, recorded consent, and CSRF protections consistent with existing auth architecture.
- Apply per-user SOS rate limits and a system-wide SMS budget.
- Add duplicate-click prevention on the UI and idempotency at the API/database level.
- Detect unusually frequent activations and alert administrators without blocking legitimate emergency use arbitrarily.
- Do not expose a public endpoint that can send arbitrary SMS to arbitrary phone numbers.

### Reliability
- Use database transaction + outbox/queue pattern.
- Make job processing idempotent.
- Handle duplicate and out-of-order Twilio callbacks.
- Do not let Google Places, geocoding, or AI services delay SMS dispatch.
- If Twilio is unavailable, preserve SOS details and display phone-call fallback.
- SMS is best-effort. Explicitly tell the user to call 112 directly in an immediate life-threatening emergency.

---

## 10. Implementation phases

### Phase 0 — Repository discovery and safety baseline
- Inspect the real monorepo paths and existing code conventions.
- Identify auth guards, user profile/contact schema, database migrations, Redis/BullMQ, environment validation, logging, and UI components.
- Verify `.env` is gitignored and secrets are never imported into frontend bundles.
- Add Twilio mock and cost-guard tests before wiring real sends.
- Deliverable: short repository findings note and implementation checklist.

### Phase 1 — Emergency contact setup
- Add emergency contact entity/migration and validation.
- Add contact GET/PUT endpoints.
- Add helper consent capture and verification state.
- Add responsive setup UI and readiness state.
- Tests: ownership, invalid E.164 number, missing consent, duplicate contact, and unauthorized access.

### Phase 2 — SOS core and secure link
- Add SOS event schema, unique idempotency key, token hash/expiry, and close/revoke function.
- Build frontend SOS confirmation and geolocation capture.
- Build `POST /v1/emergency/sos` endpoint.
- Build secure emergency page with minimal details and call 112/helper actions.
- Tests: location available/denied/timeout, duplicate click, expired token, revoked token, owner access, and no location leakage.

### Phase 3 — Twilio integration with hard cost limits
- Add server-only Twilio service and environment validation.
- Add dry-run mode, allowlist, atomic global daily quota (3 real test messages/day), one message per SOS, segment guard, and kill switch.
- Add outbox/BullMQ worker using existing infrastructure.
- Add signed status callback endpoint and state mapping.
- Unit/integration tests must mock Twilio. No real send in CI.
- Deliverable: fully tested dry-run flow and documented one-message manual smoke-test procedure.

### Phase 4 — Maps and nearby hospital lookup
- Add Google Maps URL generation from validated coordinates.
- Add optional Google Places adapter, restricted key handling, field masks, quota/timeouts, and unavailable states.
- Display only provider-sourced hospital details.
- Tests: no API key, provider timeout, empty results, missing phone/rating/hours, and valid results.

### Phase 5 — End-to-end QA and controlled live smoke test
- Test full UI/API/DB/outbox flow with Twilio mocked.
- Verify delivery status updates using signed test webhook fixtures.
- Run one controlled live test only after explicit developer action, to one allowlisted verified recipient, with daily counter at or below 3.
- Verify no more than one SMS is sent for one SOS, even with duplicate requests, worker restarts, callback replays, and page refreshes.
- Restore dry-run mode after the test.

### Phase 6 — Production readiness
- Confirm Twilio India route and emergency use-case approval/compliance with Twilio.
- Confirm production sender, budget, billing alerts, webhook HTTPS, secret rotation, and deployment configuration.
- Conduct privacy/security review and test link expiration/revocation.
- Confirm emergency number content and regional hospital-data quality.
- Only then enable production sending through deliberate deployment configuration and approval.

---

## 11. Acceptance criteria

The feature is complete only when all of the following are true:

### User experience
- [ ] Patient can configure one helper contact and record consent.
- [ ] SOS confirmation clearly explains what is shared and to whom.
- [ ] Browser location is requested only after the user confirms SOS.
- [ ] SOS still creates when location is unavailable.
- [ ] Patient immediately sees call 112 and call helper actions.
- [ ] Secure helper page displays accurate location availability and capture time.
- [ ] No fake hospital or provider details appear.

### Backend and data
- [ ] SOS request is authenticated and uses server-stored helper details.
- [ ] Idempotency prevents duplicate SOS creation and duplicate SMS for repeated requests.
- [ ] Secure link token is random, hashed in storage, expiring, revocable, and rate-limited.
- [ ] Twilio API calls exist only in the backend.
- [ ] Twilio status callbacks validate signatures and update delivery states safely.
- [ ] Logs redact tokens, PII, coordinates, message bodies, and secrets.

### Cost controls
- [ ] Dry-run is enabled by default.
- [ ] Real test sends require explicit allowlist membership.
- [ ] Global development cap is exactly 3 real messages per calendar day.
- [ ] Maximum one initial SMS per SOS event is enforced in the database/worker, not only the UI.
- [ ] Unit, integration, browser, seed, and CI tests never send a real SMS.
- [ ] Repeated clicks/retries/callbacks cannot create additional paid SMS sends.
- [ ] Segment guard prevents a test SMS exceeding the configured one-segment policy.

### Operational behaviour
- [ ] Twilio failure does not prevent SOS creation or access to the secure emergency page.
- [ ] Google Places failure does not delay SOS or hide call actions.
- [ ] UI never marks a message “delivered” based only on API acceptance.
- [ ] Production SMS cannot be enabled accidentally by a normal development build.

---

## 12. Test plan

### Unit tests
- Helper phone validation and consent checks.
- Coordinate validation and missing-location handling.
- Token generation, hashing, expiry, and revocation.
- Idempotency and one-SMS-per-SOS enforcement.
- Test recipient allowlist and daily budget reservation.
- Segment-count estimation/limit enforcement.
- Twilio status mapping and duplicate/out-of-order callback handling.
- Redaction of sensitive values in logs.

### Integration tests (Twilio mocked)
- Valid SOS creates one record and one queued notification.
- Duplicate API calls with the same idempotency key return the existing event and do not queue a second SMS.
- Duplicate worker execution does not send twice.
- Daily budget exhaustion blocks sending and preserves SOS record.
- Non-allowlisted recipient is blocked in test mode.
- Dry-run creates a simulated state and makes zero Twilio API calls.
- Twilio API rejection is recorded correctly.
- Ambiguous timeout does not trigger a blind retry.
- Signed callback updates state; invalid signature is rejected.

### Browser/end-to-end tests
- SOS confirmation and cancel.
- Geolocation success, permission denied, and timeout.
- SOS screen updates without refreshing causing a send.
- Helper secure page valid/expired/revoked states.
- Call actions render correct `tel:` destinations.
- No real SMS is sent in browser tests.

### One controlled live test only
One manual smoke test is sufficient for initial provider verification. Use a verified allowlisted test number, dry-run disabled only for that test, test mode enabled, global daily cap three, and then restore dry-run. Do not test by sending the same event repeatedly.

---

## 13. OpenHands final delivery report

After implementation, report:
1. What repository structure was discovered and which existing modules were reused.
2. Exact frontend/backend files created or changed.
3. Database migrations and commands to apply them.
4. New `.env.example` keys (never print secret values).
5. How to run the feature locally.
6. How dry-run behaves and how to perform one controlled test SMS.
7. Evidence that the global daily cap and one-SMS-per-SOS rule are enforced server-side.
8. Test commands and pass/fail results.
9. Any Twilio trial, sender, India route, DLT, account verification, or Google API configuration blocker.
10. Any production-readiness work that remains.

Do not claim the feature is fully operational in production if only mocked/dry-run tests passed.

---

## 14. Official references to verify during implementation

- [Twilio India SMS Guidelines](https://www.twilio.com/en-us/guidelines/in/sms) — India international/domestic routes and compliance notes.
- [Twilio Trial Accounts](https://www.twilio.com/docs/usage/trials) — current trial restrictions and verified recipient requirements.
- [Twilio Messages API](https://www.twilio.com/docs/messaging/api/message-resource) — message creation, sender, recipient, and status callback behaviour.
- [Twilio Global SMS on Trial Accounts](https://help.twilio.com/articles/223134087-Using-Twilio-s-Global-SMS-on-a-trial-accounts) — global destination and Geo Permissions checks.
- [Government of India — Emergency Helplines](https://www.india.gov.in/directory/helpline) — official listing of 112.

Provider pricing, trial allowances, account restrictions, and telecom rules may change. Check the live Twilio Console and official documentation before any live test or production launch.
