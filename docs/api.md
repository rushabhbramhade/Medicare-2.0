# Medicare AI API reference

The browser calls same-origin `/backend/*`; `next.config.ts` rewrites that to the API's `/api/v1/*`. Direct API base: `http://localhost:12001/api/v1`.

All patient endpoints require a Supabase access token:

```http
Authorization: Bearer <supabase-access-token>
```

Identity always comes from the verified token, never from a request body. Cross-user reads and deletes return `404`.

## Health

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/health` | none | API liveness |
| GET | `/api/v1/health/readiness` | none | Dependency readiness |

## Profile

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/profile` | — | Profile from the database, falling back to `user_metadata` |
| PATCH | `/api/v1/profile` | `{ fullName?, phone?, city?, preferredLanguage?, avatarUrl? }` | Partial update |

## Hospital Intelligence

| Method | Path | Query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/hospitals/search` | `location?`, `lat?`, `lng?`, `radius?` (metres, 200–20000), `limit?` (1–30) | Provider order: Google Places → Nominatim → Overpass |
| GET | `/api/v1/hospitals/:placeId` | `lat?`, `lng?` | Details plus optional distance |

Results include `source`, `fetchedAt`, `disclaimer`, and normalised hospital fields. Hours and emergency capacity are not guaranteed.

## Medical Vault

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/vault/documents` | — | Owner-scoped list |
| POST | `/api/v1/vault/documents` | multipart `file`, optional `label` | 25 MB limit; PDF, JPG, PNG, WEBP, HEIC, TXT |
| GET | `/api/v1/vault/documents/:id/access` | query `download?` | 60-second signed URL |
| DELETE | `/api/v1/vault/documents/:id` | — | Deletes the file and its saved analyses |
| GET | `/api/v1/vault/documents/analyzer/status` | — | Provider, model, OCR availability |
| POST | `/api/v1/vault/documents/:id/analyze` | `{ consent: true, analysisMode?: "text" \| "auto" }` | Consent is mandatory; extracts text server-side and calls the AI service |
| GET | `/api/v1/vault/documents/:id/analyses` | — | Up to 10 saved analyses, newest first |

`GET .../analyses` returns `{ analyses, available, source }`. `available: false` means the history store could not be read; an empty array with `available: true` means no analyses were saved yet. The API reads the `document_analyses` table when present and the private `medical-analyses-private` bucket as a fallback, merging both by id.

## iCare AI

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/icare/status` | — | Provider and model status |
| POST | `/api/v1/icare/chat` | `{ message, language?: "en" \| "hi" \| "mr", history?: [{ role, content }] }` | Max 4000 characters, 24 history turns |
| POST | `/api/v1/icare/chat-with-attachments` | multipart `file`, `message`, `language?`, `history?` (JSON string), `consent=true` | Attachment consent is mandatory |
| POST | `/api/v1/icare/symptom-intake` | `{ message, language?, history?, askedQuestions?: string[] }` | Bounded follow-up questions and an editable summary |

iCare history is in-memory only; chats and attachments are not stored by Medicare AI.

## Internal AI service

The API calls FastAPI at `http://localhost:8000` with `x-internal-token: $INTERNAL_SERVICE_TOKEN`. These routes are not public.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | Provider/model status |
| POST | `/chat` | Text chat |
| POST | `/icare/chat-with-attachments` | Attachment extraction plus chat |
| POST | `/icare/symptom-intake` | Symptom intake |
| GET | `/vault/analyzer/status` | Analyzer status |
| POST | `/vault/analyze` | Document analysis |

## Error shapes

NestJS validation returns `400` with `{ message, error, statusCode }`. Missing or invalid tokens return `401`; ownership failures return `404`; provider failures return `502`/`503` with a safe message. AI safety blocks return `422`.

## Emergency Intelligence

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/emergency/profile` | — | Owner-scoped helper profile |
| PUT | `/api/v1/emergency/profile` | `{ helperName, helperPhone, relationship?, patientPhone?, consentConfirmed: true }` | Consent is mandatory |
| POST | `/api/v1/emergency/geocode` | `{ query }` | Owner only. Geocodes the saved profile city for the automatic approximate-location fallback after the 60-second GPS window |
| POST | `/api/v1/emergency/events` | `{ location?: { latitude, longitude, accuracyMeters?, capturedAt?, source?, formattedAddress? }, locationUnavailable?: true }` + `Idempotency-Key` header | Creates the event and secure link, then enriches location/hospital/ambulance and sends one SMS. Repeat key within 2 minutes returns the same event |
| POST | `/api/v1/emergency/events/:id/retry-sms` | — | Owner only. Manual retry after a failed/disabled/dry-run SMS; no automatic retries |
| GET | `/api/v1/emergency/events/:id` | — | Owner only |
| POST | `/api/v1/emergency/events/:id/cancel` | `{ reason? }` | Owner only |
| GET | `/api/v1/emergency/events/:id/hospitals` | — | Google Places only. Returns `available: false` with a safe message when Google is not configured/rejects the key; never falls back to OSM |
| GET | `/api/v1/emergency/ambulances` | `city?`, `eventId?` | Verified, active directory entries only |
| GET | `/api/v1/emergency/incidents/:id` | — | Authenticated helper incident view. Allowed for the owner, an admin, or a helper whose account phone matches the event helper phone |
| GET | `/api/v1/emergency/sms-status` | — | Twilio readiness without credentials |
| GET | `/api/v1/emergency/share/:token` | — | Public helper view; token is time-limited and shows limited fields only. Add `?refresh=1` for polling without writing another `EVENT_OPENED` audit |
| POST | `/api/v1/webhooks/twilio/message-status` | Twilio form payload | Public Twilio delivery callback. Validates `X-Twilio-Signature` against `TWILIO_STATUS_CALLBACK_URL` |

Send `{ reactivate: true }` with a fresh `Idempotency-Key` to close the recent event and create a new SOS event. The SOS response includes `helperUrl` and a `shareToken`; only a hash of the token is stored. One Twilio SMS is attempted to the saved helper phone with a short `/e/<token>` link when `TWILIO_DRY_RUN=false`; dry-run records `DRY_RUN` without calling Twilio. When GPS is unavailable after a 60-second collection window, the browser calls `/emergency/geocode` with the saved profile city and uses that city centroid as an approximate location. `PROVIDER_ACCEPTED` means Twilio accepted the request, not that the helper received or read it. `DELIVERED` means Twilio's carrier callback reported delivery. Medicare AI never claims that help was dispatched.

## Medicine Intelligence

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/medicine-intelligence/search` | `q`, `form?`, `region?`, `limit?` (1–50) | Live RxNorm/openFDA/DailyMed results with per-source status |
| GET | `/api/v1/medicine-intelligence/medicines` | `q?`, `form?`, `limit?` (1–50) | Same live search (compatibility alias) |
| GET | `/api/v1/medicine-intelligence/medicines/:source/:recordId` | — | Source-specific detail with provenance |
| GET | `/api/v1/medicine-intelligence/medicines/:id` | — | Detail by encoded id, e.g. `rxnorm:197804` |
| GET | `/api/v1/medicine-intelligence/sources/status` | — | Per-source configured/available state |
| POST | `/api/v1/medicine-intelligence/compare` | `{ ids: string[] }` (2–3) | Factual comparison only |
| GET | `/api/v1/medicine-intelligence/prices/india` | — | Official NPPA/CDSCO links; no live prices |
| GET | `/api/v1/medicine-intelligence/prices/reference` | — | Alias for the official link list |
| GET | `/api/v1/medicine-intelligence/pharmacies` | `lat`, `lng`, `radius?` | Nearby pharmacy lookup with honest fallback message |
| POST | `/api/v1/medicine-intelligence/prescriptions` | multipart `file` | Private storage; PDF/JPG/PNG/WEBP/HEIC/TXT; 25 MB |
| GET | `/api/v1/medicine-intelligence/prescriptions` | — | Owner-scoped list |
| GET | `/api/v1/medicine-intelligence/prescriptions/:id` | — | Owner only |
| POST | `/api/v1/medicine-intelligence/prescriptions/:id/process` | — | Calls the internal AI extractor; returns candidates and confidence |
| POST | `/api/v1/medicine-intelligence/prescriptions/:id/confirm` | `{ medicines: [{ name, strength?, form?, instructions?, reviewed: true }] }` | Every saved item must be explicitly reviewed; otherwise `400` |
| DELETE | `/api/v1/medicine-intelligence/prescriptions/:id` | — | Deletes the record and private file |
| GET | `/api/v1/medicine-intelligence/my-medicines` | — | Owner-scoped |
| POST | `/api/v1/medicine-intelligence/my-medicines` | `{ name, genericName?, strength?, form?, instructions?, startDate?, endDate?, medicineId? }` | User-confirmed record |
| PATCH | `/api/v1/medicine-intelligence/my-medicines/:id` | partial fields, `status?` | Owner only |
| DELETE | `/api/v1/medicine-intelligence/my-medicines/:id` | — | Cascades reminders |
| GET | `/api/v1/medicine-intelligence/reminders` | — | Owner-scoped |
| POST | `/api/v1/medicine-intelligence/reminders` | `{ userMedicineId, times: ["HH:mm"], frequency, startDate, endDate?, timezone? }` | No background push is claimed |
| PATCH | `/api/v1/medicine-intelligence/reminders/:id` | partial fields | Owner only |
| DELETE | `/api/v1/medicine-intelligence/reminders/:id` | — | Owner only |
| POST | `/api/v1/medicine-intelligence/reminders/:id/status` | `{ status: "taken" \| "skipped" }` | Manual acknowledgement |

## Doctor Intelligence and appointments

| Method | Path | Body / query | Notes |
| --- | --- | --- | --- |
| GET | `/api/v1/doctor-intelligence/specialties` | — | Approved specialty list used by the AI suggestion |
| GET | `/api/v1/doctor-intelligence/doctors` | `q?`, `specialty?`, `city?`, `limit?` | Published profiles only |
| GET | `/api/v1/doctor-intelligence/doctors/:id` | — | Profile, clinics, next 21 days of availability |
| GET | `/api/v1/doctor-intelligence/doctors/:id/availability` | — | Slots only |
| GET | `/api/v1/doctor-intelligence/doctors/:id/locations` | — | Clinic locations only |
| POST | `/api/v1/doctor-intelligence/recommend-specialty` | `{ concern, language? }` | Informational specialty suggestion; emergency concerns return `emergency: true` and no specialty |
| GET | `/api/v1/doctor-intelligence/sources/status` | — | Medicare provider, HPR, UHI, and NMR source states |
| GET | `/api/v1/doctor-intelligence/doctor-provider/me` | — | Signed-in provider's profile, schedules, and source status |
| POST | `/api/v1/doctor-intelligence/doctor-provider/apply` | Doctor profile fields | Creates a pending provider profile; never auto-publishes |
| PATCH | `/api/v1/doctor-intelligence/doctor-provider/me` | Doctor profile fields | Updates the signed-in provider's profile |
| GET/POST | `/api/v1/doctor-intelligence/doctor-provider/me/schedules` | schedule rule | Weekly availability rules in the clinic timezone |
| PATCH/DELETE | `/api/v1/doctor-intelligence/doctor-provider/me/schedules/:id` | partial rule | Owner only |
| POST/DELETE | `/api/v1/doctor-intelligence/doctor-provider/me/exceptions` | `{ clinicId, date, type, startTime?, endTime?, reason? }` | Closed or custom-hours exceptions |
| GET | `/api/v1/doctor-intelligence/doctor/appointments` | — | Doctor console; admins see all appointments |
| GET | `/api/v1/appointments/me` | — | Patient's own requests |
| POST | `/api/v1/appointments` | `{ doctorId, clinicId, availabilityId, consultationType, patientNote? }` + `Idempotency-Key` header | Creates a pending request; a slot can have only one active request; replay with the same key returns the same booking |
| GET | `/api/v1/appointments/:id` | — | Patient, assigned doctor, or admin |
| PATCH | `/api/v1/appointments/:id/decision` | `{ decision: "confirmed" \| "declined", reason? }` | Doctor or admin only |
| PATCH | `/api/v1/appointments/:id/cancel` | `{ reason? }` | Patient, assigned doctor, or admin |

## Admin

Admin routes require an email in `ADMIN_EMAILS` (or an explicit admin role). All decisions are written to the audit log.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/api/v1/admin/verification-queue` | Pending doctor profiles |
| GET | `/api/v1/admin/doctors` | All profiles, including unpublished |
| POST | `/api/v1/admin/doctors/:id/verification` | `{ status, method?, sourceName?, sourceReference?, checkedAt?, nextReviewAt?, notes?, publish? }`; a verified status requires an official source name and reference |
| PATCH | `/api/v1/admin/doctors/:id/status` | `{ profileStatus: "published" \| "pending_verification" \| "suspended" \| "archived" }` |
| POST | `/api/v1/admin/doctors/:id/availability` | Adds availability slots |
| GET | `/api/v1/admin/ambulances` | All directory entries |
| POST | `/api/v1/admin/ambulances` | Creates an `UNVERIFIED` entry |
| PATCH | `/api/v1/admin/ambulances/:id` | Partial update |
| POST | `/api/v1/admin/ambulances/:id/verify` | `{ verificationStatus, sourceUrl?, notes? }` |
| DELETE | `/api/v1/admin/ambulances/:id` | Disables the entry |
| GET | `/api/v1/admin/audit-logs` | Recent audit entries |

## New internal AI routes

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/doctor/recommend-specialty` | Gemini-backed specialty suggestion; validated against the approved specialty list |
| POST | `/medicine/prescription/extract` | Multipart prescription extraction; returns candidates, confidence, and notes |

