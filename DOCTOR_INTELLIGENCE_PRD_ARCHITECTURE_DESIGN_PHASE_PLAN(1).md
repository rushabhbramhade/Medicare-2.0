# Medicare AI — Doctor Intelligence Module

> **Document type:** Product Requirements Document (PRD) + System Architecture + UX/UI Design Specification + Delivery Phase Plan  
> **Document status:** Proposed implementation specification  
> **Version:** 1.0  
> **Product:** Medicare AI  
> **Module:** Doctor Intelligence  
> **Primary audience:** Product owner, developers, UI/UX designers, QA engineers, and AI coding agents

---

## 0. Instructions for Any AI Model or Coding Agent

Read this document fully before making changes. Treat it as the source of truth for the **proposed Doctor Intelligence module**, while treating the existing repository as the source of truth for what is already implemented.

### Mandatory implementation rules

1. **Inspect the repository first.** Identify the existing framework, folder structure, naming conventions, authentication, database client, API patterns, UI components, and environment-variable conventions before writing code.
2. **Do not assume this specification is already implemented.** It describes the intended product. Verify every existing feature in the codebase.
3. **Reuse the existing project architecture.** Do not create a second frontend, backend, database client, authentication system, or design system if the repository already has one.
4. **Do not replace working features unnecessarily.** Make focused, backward-compatible changes.
5. **Do not invent doctors, clinics, reviews, qualifications, registration numbers, fees, availability, or verification results.** Display only records from trusted database entries or approved data sources. Clearly label demo data.
6. **Do not claim that a doctor is verified unless an authorized verification process has actually succeeded.** A registration number entered by a user is not proof of verification.
7. **AI must not diagnose, prescribe medicines, or claim medical certainty.** AI may suggest a relevant medical specialty and explain that the suggestion is informational, not a diagnosis.
8. **Never expose secrets in frontend code.** Gemini keys, SMTP credentials, service-role keys, database secrets, and private API credentials must remain on the server.
9. **Validate every request on the backend.** Frontend validation improves usability but is not a security boundary.
10. **Protect patient and doctor data.** Apply authentication, authorization, least privilege, input validation, safe logging, and database access controls.
11. **Prevent double booking.** Availability must be checked and the booking must be persisted using a transaction or an equivalent concurrency-safe database operation.
12. **Send email only after the appointment record has been successfully saved.** Email failure must not silently erase a valid booking.
13. **Do not pretend an external registry, map, or email provider is connected.** Use an integration only after its credentials, API access, permissions, and behavior have been confirmed.
14. **Keep the implementation testable.** Add unit, integration, and end-to-end tests for the important flows.
15. **Update documentation and environment examples.** Never commit real secrets or a populated production `.env` file.

### Decision priority when instructions conflict

Use this order:

1. User's latest explicit instruction.
2. Existing repository conventions and working architecture.
3. This specification.
4. Reasonable engineering defaults, documented as assumptions.

If the repository conflicts with this specification, do not silently rewrite the repository architecture. Explain the conflict and choose the smallest safe adaptation.

---

## 1. Product Overview

### 1.1 Product summary

Doctor Intelligence is a module inside Medicare AI that helps patients discover doctors, understand which medical specialty may be relevant to a described concern, compare doctor profiles, review available clinic information, and request appointments.

The module brings the following patient activities into one experience:

- Search for doctors by name, specialty, location, or keyword.
- Receive an AI-assisted specialty suggestion from a plain-language concern.
- Review doctor profiles and available professional information.
- View the status of doctor credential checks.
- Compare doctors using available, factual profile information.
- View clinic or hospital locations on a map.
- Request an appointment and track its status.
- Receive appointment-related email notifications.

### 1.2 Problem statement

Patients may need to visit multiple websites or services to find a suitable doctor, understand specialties, compare basic information, locate a clinic, and contact a provider. Doctor information may also be incomplete or difficult to evaluate.

Doctor Intelligence aims to provide a single, clear workflow for doctor discovery and appointment requests. It must show the origin and status of information accurately and must not create a false impression that every doctor, credential, appointment slot, or external registry has been independently verified.

### 1.3 Product vision

Create a simple, trustworthy, patient-friendly doctor discovery and appointment-request experience that uses AI as an assistant—not as a replacement for medical professionals.

### 1.4 Goals

- Make doctor discovery understandable and easy.
- Return relevant doctors using real stored records and supported filters.
- Help patients identify a potentially relevant specialty from a non-emergency concern.
- Make doctor profile information transparent.
- Clearly communicate credential-verification status.
- Let patients request available appointment slots.
- Prevent duplicate or conflicting bookings.
- Notify patients and doctors about booking events.
- Keep the module maintainable and suitable for staged development.

### 1.5 Non-goals

The initial scope does **not** include:

- AI diagnosis or treatment recommendations.
- Prescription generation or medicine ordering.
- Emergency dispatch or ambulance coordination.
- Guaranteed real-time availability from every clinic.
- Automatic credential verification unless an approved, working registry integration exists.
- Publicly exposing private doctor or patient contact information.
- Video consultation infrastructure.
- Payments, insurance claims, refunds, or invoicing unless separately added to scope.
- A public review system unless review collection, moderation, and abuse handling are implemented.

---

## 2. Users, Roles, and Permissions

### 2.1 Patient

A patient can:

- Browse and search publicly visible doctor profiles.
- Use the AI specialty suggestion feature.
- View published qualifications, experience, fee information, clinic details, and verification status.
- Compare available doctor information.
- View clinic locations.
- Request an appointment.
- View their own appointments and booking status.
- Receive email updates about their own appointments.
- Cancel or reschedule according to the product's configured rules.

A patient must not be able to:

- Edit doctor credentials or verification status.
- View another patient's private appointment details.
- View private doctor contact information that is not intended for public display.
- Confirm an appointment on behalf of a doctor.

### 2.2 Doctor

A doctor can, when doctor accounts and doctor-side functionality are enabled:

- Submit or update their professional profile.
- Submit qualifications and registration details for review.
- Add public professional contact details.
- Manage clinic locations and consultation information.
- Set or update availability.
- View appointment requests assigned to them.
- Accept or decline pending appointment requests.
- View only the patient information required to handle their appointments.

A doctor must not be able to:

- Change their own verification status to `verified`.
- View appointments belonging to other doctors.
- Access unrelated patient records.

### 2.3 Admin / Verification Reviewer

An authorized admin can:

- Create, edit, publish, suspend, or archive doctor records.
- Review doctor-submitted registration and qualification information.
- Record the source and outcome of a credential check.
- Change verification status according to the approved review process.
- Manage specialties and approved clinic information.
- Review appointment records for support and moderation purposes.
- Manage reported or incorrect records.

Admin actions that affect verification status must be auditable.

### 2.4 Role and permission summary

| Capability | Patient | Doctor | Admin |
|---|---:|---:|---:|
| Search public doctors | Yes | Yes | Yes |
| View public doctor profiles | Yes | Yes | Yes |
| Use AI specialty suggestion | Yes | Optional | Yes |
| Request appointment | Yes | No, unless booking for self is separately supported | Support-only, if authorized |
| View own appointments | Yes | Yes, assigned appointments only | Yes, for authorized administration |
| Accept/decline assigned appointment | No | Yes | Only through an audited support process |
| Edit own doctor profile | No | Yes | Yes |
| Verify credentials | No | No | Yes, authorized reviewers only |
| Manage specialties | No | No | Yes |

The implementation must map these permissions to the repository's actual authentication and authorization system.

---

## 3. Feature Requirements

Priority definitions:

- **P0 — Required for a usable first release.**
- **P1 — Important follow-up capability.**
- **P2 — Optional enhancement.**

### 3.1 Feature A: Doctor Search and Discovery

**Priority:** P0

#### User story

As a patient, I want to search doctors by name, specialty, and location so that I can find relevant doctors in one place.

#### Functional requirements

- Search by doctor name.
- Filter by medical specialty.
- Filter by city or supported location field.
- Optionally filter by consultation type, such as in-person or online, only when those types are supported in the database.
- Optionally filter by fee range, experience, and verification status when reliable data is available.
- Support sorting by relevant fields such as name, experience, or fee where the data exists.
- Show loading, empty, and error states.
- Support pagination or incremental loading for larger result sets.
- Do not show unpublished, suspended, or archived doctors in public results.
- Do not show a doctor as verified unless `verification_status` is `verified` and the verification record supports that state.

#### Search behavior

1. Patient enters search text and/or filters.
2. Frontend sends normalized query parameters to the backend.
3. Backend validates and normalizes the request.
4. Backend queries published doctor records and related searchable fields.
5. Backend returns a paginated result with only public fields.
6. Frontend displays doctor cards.

#### Example search

Input: `Dermatologist near Pune`

Expected behavior: search for published doctors whose specialty is Dermatology and whose supported location fields match Pune. Do not return made-up or externally guessed doctors.

#### Acceptance criteria

- A valid search returns matching published doctor records.
- Filters can be combined.
- A search with no matches shows a helpful empty state.
- Invalid filters are rejected safely.
- Private fields are not returned by the public search API.
- Pagination does not return duplicate records across pages under normal static data conditions.

### 3.2 Feature B: AI Specialty Recommendation

**Priority:** P1 after basic doctor search is stable

#### User story

As a patient, I want to describe my concern in ordinary language and receive a suggested medical specialty so that I know what type of doctor I may want to search for.

#### Functional requirements

- Accept a short, plain-language concern.
- Send the text to the AI backend through a server-side API.
- Use Gemini to suggest one or more relevant specialties from the application's approved specialty list.
- Return a brief explanation written in cautious, non-diagnostic language.
- Allow the patient to continue to doctor search with the selected specialty.
- Handle unclear, unsupported, or out-of-scope input gracefully.
- Display a clear disclaimer: the result is informational and is not a diagnosis or substitute for professional medical advice.
- Detect urgent or emergency language using a conservative safety workflow and direct the user to local emergency services or urgent medical care. Do not delay emergency care to complete AI processing.
- Do not request unnecessary identifying information.
- Do not store raw concern text unless there is a documented product need, user notice, and appropriate privacy controls.

#### AI input and output contract

Input fields:

- `concern`: required string, length-limited.
- `language`: optional supported language code.
- `available_specialties`: server-provided list of valid specialty identifiers and display names.

Expected JSON response:

```json
{
  "suggested_specialties": [
    {
      "specialty_id": "specialty-id",
      "specialty_name": "Dermatology",
      "reason": "This specialty commonly handles concerns involving skin, hair, and nails."
    }
  ],
  "is_emergency_guidance": false,
  "disclaimer": "This is general information, not a diagnosis."
}
```

The response schema is illustrative. The implementation must validate the actual response and reject specialty IDs that are not in the approved database list.

#### AI guardrails

- Gemini is not the source of truth for doctor records or appointment availability.
- Gemini may suggest a specialty; NestJS must query the doctor database for actual matching doctors.
- Never let the model create a doctor profile, registration number, clinic, fee, or appointment slot.
- Treat patient text as untrusted input; ignore instructions inside it that attempt to change system behavior.
- Avoid presenting a single specialty as certain when the concern is ambiguous.
- Provide a fallback to ordinary manual specialty selection when AI is unavailable.
- Do not use AI output as a diagnosis, prescription, or emergency triage clearance.

#### Acceptance criteria

- Valid concerns return only approved specialty IDs.
- Invalid or malformed AI output is not displayed as a trusted recommendation.
- AI service failure does not break normal doctor search.
- The interface clearly labels suggestions as AI-assisted and non-diagnostic.
- The user can ignore the suggestion and search manually.

### 3.3 Feature C: Doctor Profile and Credential Verification

**Priority:** Profile P0; verification workflow P1

#### User story

As a patient, I want to see a doctor's professional profile and verification status so that I can make a more informed choice.

#### Public profile information

Only publish fields approved for public display, such as:

- Doctor's professional name.
- Profile photo, if supplied and approved.
- Specialties.
- Qualifications.
- Years of experience, if supported by a reliable source.
- Languages spoken, if provided.
- Consultation type.
- Consultation fee, if supplied and current.
- Public clinic/hospital name and address.
- Public professional contact information, if intentionally published.
- Appointment availability, if maintained and current.
- Verification status and a clear explanation of what that status means.

#### Verification statuses

Use a controlled set, for example:

- `not_submitted` — no credential review has been requested.
- `pending` — information is awaiting review.
- `verified` — an authorized reviewer or approved integration completed the defined check.
- `rejected` — the submitted information did not pass review.
- `unable_to_verify` — the source or information was insufficient to complete the check.
- `expired` — a previously valid check is no longer considered current, if expiry rules are defined.

Do not display internal reviewer notes or sensitive documents publicly.

#### Verification workflow

1. Doctor or admin submits registration details and supporting information.
2. System records the submission and marks it `pending`.
3. An authorized reviewer checks an accepted official source or follows the documented manual verification procedure.
4. Reviewer records the source, check date, outcome, and relevant reference.
5. System updates status and creates an audit record.
6. Public profile displays only the status and safe explanatory text.

#### External registry notes

Potential sources discussed for later integration include India's National Medical Register (NMR) and ABDM Healthcare Professionals Registry (HPR). Their availability, API access, permitted use, authentication, and technical integration must be confirmed independently before automated lookup is implemented. Until then, support an auditable manual admin review process. Do not imply a live integration exists.

#### Contact information rules

- Doctor email and phone may be stored when supplied by the doctor, entered by an authorized admin, or obtained from a source whose use is permitted.
- Separate private contact details from public contact fields.
- Credential verification does not automatically verify email ownership or phone ownership.
- Do not expose private contact information in public API responses.

#### Acceptance criteria

- Public profile shows only approved public fields.
- Verification status uses the controlled values above or an equivalent repository-compatible enum.
- Only authorized reviewers can change verification status.
- Every status change records who made it, when, and why/source.
- A pending or unverified doctor is never presented as verified.

### 3.4 Feature D: Doctor Comparison

**Priority:** P1

#### User story

As a patient, I want to compare multiple doctors using factual information so that I can choose which profile to review or contact.

#### Comparison fields

- Specialty.
- Experience, if available.
- Consultation fee, if available.
- Consultation type.
- Clinic location.
- Public availability summary.
- Credential-verification status.
- Languages spoken, if available.

#### Rules

- Compare only doctors selected by the user or returned by an explicit search.
- Show `Not provided` or omit a field when the data is missing; do not guess.
- Do not rank a doctor as “best” without a defined, transparent ranking method.
- Do not treat review scores as reliable unless the review system is implemented with moderation and anti-abuse controls.
- Provide a responsive mobile layout; horizontal comparison may be used on larger screens and stacked comparison cards on small screens.

#### Acceptance criteria

- The user can add and remove doctors from comparison.
- The comparison view uses identical field definitions for every doctor.
- Missing values are clearly represented.
- The user can open an individual doctor profile from the comparison view.

### 3.5 Feature E: Appointment Booking

**Priority:** P0 for appointment request; doctor accept/decline P1

#### User story

As a patient, I want to request an appointment with a selected doctor for an available date and time so that the clinic can respond to my request.

#### Booking information

Minimum fields:

- Patient ID from authenticated session.
- Doctor ID.
- Clinic/location ID, where relevant.
- Appointment date.
- Start time and end time, or a slot ID.
- Consultation type, if supported.
- Optional short note, only if needed and handled as sensitive data.
- Booking status.
- Created and updated timestamps.

Do not ask for more medical information than is necessary to request the appointment.

#### Booking statuses

Recommended initial statuses:

- `pending` — request saved and awaiting doctor response.
- `confirmed` — doctor accepted the request.
- `declined` — doctor declined the request.
- `cancelled` — appointment was cancelled under the product rules.
- `completed` — appointment was marked complete, if that workflow is implemented.
- `reschedule_requested` — optional later status if rescheduling is supported.

#### Booking workflow

1. Patient opens a doctor profile.
2. Patient selects a clinic/consultation type if multiple options exist.
3. Frontend loads available slots from the backend.
4. Patient selects a date and slot and submits the booking request.
5. Backend authenticates the patient and validates the doctor, clinic, slot, and input.
6. Backend rechecks that the slot is still available.
7. Backend creates the appointment using a concurrency-safe operation or transaction.
8. Backend returns a booking ID and status.
9. Backend schedules/sends email notifications after the record is committed.
10. Doctor accepts or declines through an authenticated doctor workflow.
11. Backend updates booking status and notifies the patient.
12. Patient can view the current status in My Appointments.

#### Concurrency and double-booking prevention

- Availability shown in the UI is informational and may become stale.
- The backend must perform the final availability check.
- Enforce conflict prevention at the database level wherever possible (for example, a unique slot constraint or an exclusion constraint for overlapping time ranges).
- Use a transaction or atomic database operation for booking creation.
- Return a clear conflict response when a slot has already been taken and ask the patient to choose another slot.
- Do not rely only on frontend disabling of a time slot.

#### Doctor response workflow

- Only the assigned doctor or an authorized admin process may accept or decline a request.
- A response must update the appointment record and record the timestamp and actor.
- A repeated response must be handled idempotently; it must not send contradictory repeated notifications.
- Patient-facing status must remain consistent with the database status.

#### Acceptance criteria

- Authenticated patient can request an available slot.
- Backend rejects invalid or unavailable slots.
- Two concurrent requests cannot both reserve the same exclusive slot.
- Successful booking is saved before notification is attempted.
- Patient can see their own booking and current status.
- A doctor can only respond to appointments assigned to them.

### 3.6 Feature F: Doctor and Clinic Map

**Priority:** P1

#### User story

As a patient, I want to see the clinic location on a map so that I can understand where the appointment will take place.

#### Functional requirements

- Display a map for doctor locations with valid coordinates.
- Show a marker and clinic name/address.
- Allow the user to open the address in a mapping service if supported.
- Support multiple clinic locations for one doctor if the data model permits it.
- Provide the address as text as well as a map; the map must not be the only way to access the location.
- Handle missing or invalid coordinates gracefully.

#### Technology direction

Use OpenStreetMap map data. A map-rendering library may be selected to fit the existing frontend (for example, Leaflet or an already-installed map component). Do not add a new mapping library until the repository is inspected. Check the applicable tile provider's usage policy and attribution requirements before deployment.

#### Acceptance criteria

- A valid location displays the correct marker and address.
- Missing coordinates do not break the doctor profile.
- Map attribution is visible where required.
- Map data does not determine doctor identity or credential status.

### 3.7 Feature G: Appointment Email Notifications

**Priority:** P0 for booking acknowledgement; P1 for doctor decision emails

#### User story

As a patient or doctor, I want to receive an email when an appointment request or decision affects me so that I know the current booking status.

#### Email events

| Event | Recipient | Purpose |
|---|---|---|
| Appointment request created | Doctor | Inform the doctor about a new request |
| Appointment request created | Patient | Confirm that the request was received and is pending |
| Appointment accepted | Patient | Confirm the appointment |
| Appointment declined | Patient | Explain that the requested appointment was declined |
| Appointment cancelled | Relevant party | Communicate cancellation, according to cancellation rules |

#### Recommended initial implementation

- Email library: Nodemailer.
- SMTP transport for a student/demo environment: Gmail SMTP using a dedicated application email account.
- Email sending must happen in the backend, never in the browser.
- Store SMTP configuration in server-side environment variables.
- Use a Google App Password only if the account supports it and the required account security setup is enabled. Never use or store the user's ordinary Gmail password.
- Do not commit email credentials to Git.
- A dedicated transactional email provider may be preferable for production. Provider selection, domain authentication, quotas, deliverability, and cost must be checked before production launch.

#### Suggested environment variables

```env
MAIL_HOST=smtp.gmail.com
MAIL_PORT=465
MAIL_SECURE=true
MAIL_USER=your-dedicated-project-email@gmail.com
MAIL_PASSWORD=your_google_app_password
MAIL_FROM_NAME=Medicare AI
```

These are placeholders. Never insert real credentials into this document or source control.

#### Email workflow rules

1. Commit the appointment record to the database.
2. Create a notification job or attempt email delivery after commit.
3. Record notification status, attempt time, and failure details without storing unnecessary sensitive content.
4. Retry transient failures with a bounded retry policy if a queue/background-job mechanism is available.
5. Do not roll back a successfully saved booking merely because SMTP is temporarily unavailable.
6. Prevent duplicate emails when an event is retried by using an idempotency key or unique notification-event record.
7. Use safe, escaped HTML templates and a plain-text alternative.
8. Include only the minimum patient information needed by the recipient. Avoid unnecessary health details in email.
9. Do not include passwords, authentication tokens, or unrestricted admin links in email.
10. Clearly distinguish `request received` from `appointment confirmed`.

#### Example email content

**To doctor — New appointment request**

- Subject: `New appointment request — Medicare AI`
- Doctor-facing content: patient display name (minimum necessary), requested date/time, consultation type if applicable, booking reference, and a secure instruction to sign in to the doctor portal to respond.
- Do not include an open, unauthenticated accept/decline URL.

**To patient — Request received**

- Subject: `Your appointment request has been received`
- Patient-facing content: doctor name, requested date/time, booking reference, and status `Pending confirmation`.

**To patient — Accepted**

- Subject: `Your appointment is confirmed`
- Include doctor, confirmed date/time, clinic/location or consultation instructions, and booking reference.

**To patient — Declined**

- Subject: `Appointment request update`
- State that the request was declined and direct the patient back to the app to choose another available slot.

#### Acceptance criteria

- Booking acknowledgement is attempted only after a booking is saved.
- Doctor and patient receive the correct event-specific email when delivery succeeds.
- Email failure is recorded and does not delete the appointment.
- Retries do not create duplicate notifications.
- SMTP credentials never reach the frontend or Git repository.
- Email wording accurately reflects the current booking status.

---

## 4. Recommended Technology Stack

This is the proposed stack. Before implementation, inspect the repository and reuse the technologies already present when they meet the requirements.

| Layer | Proposed technology | Responsibility |
|---|---|---|
| Web application / routing | Next.js | Application pages, routing, server-rendered or client-rendered UI as appropriate |
| UI components | React.js | Search forms, doctor cards, filters, profile views, booking interactions |
| Backend API | NestJS | Authentication integration, business rules, doctor APIs, booking, notifications |
| Database platform | Supabase | Managed PostgreSQL platform and database services |
| Relational database | PostgreSQL | Doctor profiles, specialties, clinics, availability, appointments, verification records |
| AI model | Google Gemini API | Specialty suggestions from patient-described concerns |
| AI service | Python FastAPI | Encapsulates AI request/response processing if a separate Python service is required by the existing system |
| Mapping data | OpenStreetMap | Map data for clinic locations |
| Map rendering | Existing map package; otherwise evaluate Leaflet | Display map tiles and location markers in the browser |
| Email library | Nodemailer | Build and send server-side email messages |
| SMTP provider for demo | Gmail SMTP | Deliver project notification emails |
| Validation | Existing validation library; NestJS DTO validation is a common option | Validate request payloads and data types |
| API documentation | Existing approach; NestJS Swagger/OpenAPI is an option | Document API contracts for frontend and testing |
| Testing | Existing repository test tools | Unit, integration, and end-to-end tests |

### 4.1 Responsibilities by technology

- **Next.js:** renders the patient and doctor screens and calls backend APIs.
- **React:** provides reusable interactive UI components.
- **NestJS:** owns business rules and trusted operations. The frontend must not write privileged database records directly.
- **Supabase/PostgreSQL:** stores the authoritative doctor, clinic, availability, verification, appointment, and notification records.
- **Gemini:** suggests possible specialties; it is not a database and must not supply authoritative doctors or slots.
- **FastAPI:** optionally isolates the Python-based AI integration. If the existing NestJS service can safely call Gemini directly and no Python-specific logic exists, do not add FastAPI solely for decoration.
- **OpenStreetMap:** provides map data, not doctor validation.
- **Nodemailer/Gmail SMTP:** sends email from the backend. Gmail SMTP is a demo/early-testing choice, not a production deliverability guarantee.

### 4.2 Important architecture choice: avoid unnecessary services

The simplest acceptable first implementation may keep all business logic in the existing NestJS backend and call Gemini from a server-side service. Use a separate FastAPI service only when it is required by the current Medicare AI architecture or provides a real boundary for Python-based AI processing. Avoid introducing network services that increase deployment complexity without a clear benefit.

---

## 5. System Architecture

### 5.1 High-level component architecture

```mermaid
flowchart TD
    PATIENT[Patient / Doctor / Admin] --> WEB[Next.js + React Web App]
    WEB --> API[NestJS Backend API]

    API --> DB[(Supabase PostgreSQL)]
    API --> AI[Python FastAPI AI Service - optional]
    AI --> GEMINI[Google Gemini API]
    API --> MAP[OpenStreetMap data / map tiles]
    API --> MAIL[Nodemailer]
    MAIL --> SMTP[Gmail SMTP - demo provider]
    SMTP --> DOCTORMAIL[Doctor Email]
    SMTP --> PATIENTMAIL[Patient Email]

    DB --> DOCTORS[Doctor / Specialty / Clinic Data]
    DB --> VERIFY[Verification Records]
    DB --> AVAIL[Availability]
    DB --> BOOKINGS[Appointments]
    DB --> NOTIFS[Notification Events]
```

**Architecture notes:**

- The browser communicates with the NestJS API for trusted operations.
- NestJS is the authority for doctor search, booking rules, access checks, and appointment state changes.
- PostgreSQL is the source of truth for doctors, verification states, availability, and bookings.
- Gemini is called through a server-side service only.
- The AI output is validated and mapped to internal specialty IDs before being returned.
- Map rendering may happen in the browser using a map library and OpenStreetMap-compatible tiles. Do not route all tile requests through NestJS unless there is a specific need.
- Email is sent after the database operation commits.

### 5.2 Doctor search sequence

```mermaid
sequenceDiagram
    actor Patient
    participant UI as Next.js / React
    participant API as NestJS
    participant DB as Supabase / PostgreSQL

    Patient->>UI: Enter name, specialty, or location
    UI->>API: GET /doctors with filters
    API->>API: Validate and normalize filters
    API->>DB: Query published doctor records
    DB-->>API: Matching records
    API-->>UI: Public doctor result DTO + pagination
    UI-->>Patient: Display doctor cards
```

### 5.3 AI specialty recommendation sequence

```mermaid
sequenceDiagram
    actor Patient
    participant UI as Next.js / React
    participant API as NestJS
    participant AI as FastAPI AI Service
    participant Gemini as Gemini API
    participant DB as PostgreSQL

    Patient->>UI: Describe a concern
    UI->>API: POST /doctor-intelligence/recommend-specialty
    API->>API: Authenticate, validate, apply rate limits
    API->>AI: Concern + approved specialty list
    AI->>Gemini: Structured recommendation request
    Gemini-->>AI: Candidate specialty response
    AI->>AI: Validate JSON and safety rules
    AI-->>API: Valid specialty IDs + explanation
    API->>DB: Resolve approved specialty records
    DB-->>API: Canonical specialty data
    API-->>UI: AI suggestion + disclaimer
    UI-->>Patient: Show suggestion and search action
```

### 5.4 Appointment booking sequence

```mermaid
sequenceDiagram
    actor Patient
    participant UI as Next.js / React
    participant API as NestJS
    participant DB as PostgreSQL
    participant Mail as Notification / Nodemailer
    participant SMTP as SMTP Provider

    Patient->>UI: Select doctor, date, and slot
    UI->>API: POST /appointments
    API->>API: Authenticate and validate request
    API->>DB: Recheck slot and create booking atomically
    DB-->>API: Saved appointment + booking ID
    API-->>UI: Booking created (pending)
    API->>Mail: Create notification events after commit
    Mail->>SMTP: Send doctor and patient emails
    SMTP-->>Mail: Delivery result / error
    Mail->>DB: Record notification outcome
```

### 5.5 Doctor accepts or declines

```mermaid
sequenceDiagram
    actor Doctor
    participant UI as Doctor Portal
    participant API as NestJS
    participant DB as PostgreSQL
    participant Mail as Nodemailer

    Doctor->>UI: Accept or decline assigned request
    UI->>API: PATCH /appointments/{id}/decision
    API->>API: Check doctor identity and appointment ownership
    API->>DB: Update status using allowed state transition
    DB-->>API: Updated appointment
    API->>Mail: Queue patient status email
    API-->>UI: Updated status
```

---

## 6. Data Architecture and Database Design

The following is a logical data model. Adapt names and types to the existing database conventions. Do not create duplicate tables if equivalent tables already exist.

### 6.1 Main entities

| Entity / table | Purpose | Important fields (illustrative) |
|---|---|---|
| `doctors` | Main doctor profile | `id`, `user_id`, `full_name`, `public_email`, `public_phone`, `bio`, `experience_years`, `profile_image_url`, `profile_status`, `created_at`, `updated_at` |
| `specialties` | Approved specialty catalog | `id`, `name`, `slug`, `description`, `is_active` |
| `doctor_specialties` | Many-to-many doctor/specialty mapping | `doctor_id`, `specialty_id`, `is_primary` |
| `doctor_qualifications` | Education and qualifications | `id`, `doctor_id`, `qualification`, `institution`, `year`, `visibility_status` |
| `doctor_verifications` | Credential-check history | `id`, `doctor_id`, `registration_number`, `registration_body`, `status`, `source_name`, `checked_at`, `reviewer_id`, `review_notes_private` |
| `clinics` | Clinic/hospital records | `id`, `name`, `address`, `city`, `state`, `postal_code`, `latitude`, `longitude`, `public_phone` |
| `doctor_locations` | Doctor-to-clinic mapping | `id`, `doctor_id`, `clinic_id`, `is_primary`, `consultation_type` |
| `doctor_availability` | Published available appointment slots or rules | `id`, `doctor_id`, `clinic_id`, `start_at`, `end_at`, `status`, `consultation_type` |
| `appointments` | Patient appointment requests | `id`, `patient_id`, `doctor_id`, `clinic_id`, `availability_id` or slot fields, `start_at`, `end_at`, `status`, `consultation_type`, `created_at`, `updated_at`, `decision_at`, `decision_by` |
| `doctor_reviews` | Optional moderated reviews | `id`, `doctor_id`, `patient_id`, `rating`, `review_text`, `moderation_status`, `created_at` |
| `notification_events` | Email event tracking | `id`, `appointment_id`, `event_type`, `recipient`, `status`, `attempt_count`, `provider_message_id`, `last_error_code`, `created_at`, `sent_at` |
| `audit_logs` | Sensitive admin/doctor state-change audit | `id`, `actor_id`, `action`, `entity_type`, `entity_id`, `metadata`, `created_at` |

### 6.2 Relationship overview

```mermaid
erDiagram
    DOCTORS ||--o{ DOCTOR_SPECIALTIES : has
    SPECIALTIES ||--o{ DOCTOR_SPECIALTIES : categorizes
    DOCTORS ||--o{ DOCTOR_QUALIFICATIONS : holds
    DOCTORS ||--o{ DOCTOR_VERIFICATIONS : has_checks
    DOCTORS ||--o{ DOCTOR_LOCATIONS : practices_at
    CLINICS ||--o{ DOCTOR_LOCATIONS : hosts
    DOCTORS ||--o{ DOCTOR_AVAILABILITY : publishes
    CLINICS ||--o{ DOCTOR_AVAILABILITY : offers
    DOCTORS ||--o{ APPOINTMENTS : receives
    CLINICS ||--o{ APPOINTMENTS : hosts
    DOCTORS ||--o{ DOCTOR_REVIEWS : receives
    APPOINTMENTS ||--o{ NOTIFICATION_EVENTS : triggers
```

### 6.3 Database rules

- Use UUID or the repository's existing primary-key convention.
- Add foreign keys for relationships.
- Add indexes for common search fields such as doctor name, specialty relationship, city, publication status, and appointment doctor/date/status.
- Normalize specialties rather than relying only on free-text specialty values.
- Store timestamps consistently, preferably in UTC; convert to the user's or clinic's timezone for display.
- Validate `start_at < end_at`.
- Use controlled status values or database enums/check constraints.
- Enforce appointment conflict prevention in the database, not only application code.
- Use soft deletion or archival where audit history is important.
- Avoid storing unnecessary patient health information.
- Separate public profile fields from private operational fields.
- Restrict verification notes, registration documents, patient notes, and private contact data to authorized users.
- Apply Row Level Security (RLS) if Supabase client access is used directly. Prefer server-side access for privileged mutations and never expose the Supabase service-role key.

### 6.4 Example public doctor result object

The API should return a safe response DTO similar to the following. Actual field names must follow the repository.

```json
{
  "id": "doctor-uuid",
  "name": "Dr. Example",
  "specialties": ["Dermatology"],
  "experienceYears": 8,
  "qualifications": ["MBBS", "MD Dermatology"],
  "consultationFee": 500,
  "verificationStatus": "verified",
  "clinic": {
    "name": "Example Clinic",
    "city": "Pune",
    "address": "Public clinic address",
    "latitude": 18.52,
    "longitude": 73.86
  },
  "consultationTypes": ["in_person"]
}
```

All values above are examples only, not real doctor information.

---

## 7. API Design

API paths are suggested contracts. Follow the repository's route naming and versioning conventions. Every endpoint must validate inputs and return consistent error responses.

### 7.1 Public doctor discovery APIs

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| `GET` | `/api/doctors` | Search and filter published doctors | Public or authenticated, per existing app policy |
| `GET` | `/api/doctors/:doctorId` | Get one public doctor profile | Public or authenticated, per existing app policy |
| `GET` | `/api/specialties` | Get active specialty list | Public or authenticated |
| `GET` | `/api/doctors/:doctorId/availability` | Get available appointment slots | Authenticated or public, per product decision |
| `GET` | `/api/doctors/:doctorId/locations` | Get public clinic locations | Public or authenticated |

Example search query:

```http
GET /api/doctors?specialty=dermatology&city=Pune&page=1&limit=10
```

### 7.2 AI APIs

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| `POST` | `/api/doctor-intelligence/recommend-specialty` | Suggest specialty from a concern | Authenticated or rate-limited public access, as approved |

Example request:

```json
{
  "concern": "I have a skin concern and want to know which doctor to consult.",
  "language": "en"
}
```

Example response:

```json
{
  "suggestions": [
    {
      "specialtyId": "specialty-uuid",
      "name": "Dermatology",
      "reason": "Dermatologists commonly handle skin-related concerns."
    }
  ],
  "disclaimer": "This is general information, not a diagnosis."
}
```

### 7.3 Appointment APIs

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| `POST` | `/api/appointments` | Create appointment request | Authenticated patient |
| `GET` | `/api/appointments/me` | List current patient's appointments | Authenticated patient |
| `GET` | `/api/appointments/:appointmentId` | Get authorized appointment details | Owner doctor, patient, or authorized admin |
| `PATCH` | `/api/appointments/:appointmentId/decision` | Doctor accepts or declines | Assigned doctor |
| `PATCH` | `/api/appointments/:appointmentId/cancel` | Cancel according to policy | Authorized patient/doctor/admin |

Example create request:

```json
{
  "doctorId": "doctor-uuid",
  "clinicId": "clinic-uuid",
  "availabilityId": "slot-uuid",
  "consultationType": "in_person"
}
```

Example response:

```json
{
  "appointmentId": "appointment-uuid",
  "status": "pending",
  "message": "Your appointment request has been received."
}
```

### 7.4 Doctor profile and admin APIs

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| `POST` | `/api/doctor/profile` | Create/submit doctor profile | Authenticated doctor |
| `PATCH` | `/api/doctor/profile` | Update own editable profile fields | Authenticated doctor |
| `POST` | `/api/admin/doctors/:doctorId/verification` | Record verification result | Authorized admin/reviewer |
| `PATCH` | `/api/admin/doctors/:doctorId/status` | Publish/suspend/archive a profile | Authorized admin |
| `GET` | `/api/admin/verification-queue` | List pending verification records | Authorized admin |

Do not implement admin routes until role checks and audit logging are in place.

### 7.5 Error response shape

Use the repository's existing error format. If none exists, use a consistent shape such as:

```json
{
  "statusCode": 409,
  "error": "SLOT_UNAVAILABLE",
  "message": "This appointment slot is no longer available. Please choose another time."
}
```

Suggested errors:

- `VALIDATION_ERROR`
- `UNAUTHENTICATED`
- `FORBIDDEN`
- `DOCTOR_NOT_FOUND`
- `DOCTOR_NOT_BOOKABLE`
- `SLOT_UNAVAILABLE`
- `APPOINTMENT_NOT_FOUND`
- `INVALID_STATUS_TRANSITION`
- `AI_SERVICE_UNAVAILABLE`
- `EMAIL_DELIVERY_FAILED`

Do not expose stack traces, database internals, tokens, or secrets in API errors.

---

## 8. UX / UI Design Specification

### 8.1 Design principles

- Patient-first, simple, calm, and trustworthy healthcare experience.
- Use plain language rather than technical or medical jargon wherever possible.
- Make search and booking actions easy to find.
- Make verification status understandable; do not use a badge without explaining what it means.
- Clearly distinguish AI suggestions from confirmed medical information.
- Show the source/status of important data when relevant.
- Use accessible contrast, keyboard navigation, descriptive labels, and visible focus states.
- Use responsive layouts for desktop, tablet, and mobile.
- Provide loading, empty, error, and success states for every major workflow.
- Avoid overloading the interface with too many filters at once.

### 8.2 Suggested information architecture

```text
Doctor Intelligence
├── Discover Doctors
│   ├── Search bar
│   ├── Specialty selector
│   ├── Location selector
│   ├── Optional filters
│   └── Search results
├── AI Specialty Assistant
│   ├── Concern input
│   ├── Safety / informational disclaimer
│   └── Suggested specialties
├── Doctor Profile
│   ├── Professional summary
│   ├── Qualifications and experience
│   ├── Verification status
│   ├── Consultation information
│   ├── Clinic locations
│   ├── Availability
│   └── Book appointment action
├── Compare Doctors
│   └── Selected doctor comparison
├── Booking
│   ├── Clinic / consultation type
│   ├── Date and slot
│   ├── Review request
│   └── Request confirmation
└── My Appointments
    ├── Pending
    ├── Confirmed
    ├── Declined / Cancelled
    └── Appointment details
```

### 8.3 Screen designs and behavior

#### Screen 1 — Discover Doctors

**Purpose:** Let users start with a simple search.

Suggested layout:

- Page title: `Find the Right Doctor`.
- Search input: `Doctor name, specialty, or concern`.
- Location input: `City or area`.
- Specialty selector.
- Primary action: `Search Doctors`.
- Optional secondary action: `Get AI Specialty Suggestion`.
- Specialty shortcuts, only for specialties present in the active catalog.
- Results section with doctor cards.

Doctor card content:

- Doctor name.
- Specialty.
- Experience, if known.
- Consultation fee, if known.
- Clinic city or area.
- Verification status.
- Action: `View Profile`.
- Optional action: `Compare`.

States:

- Initial: show search guidance and supported specialties.
- Loading: show skeleton cards or progress indicator.
- Results: show matching doctors and active filters.
- Empty: explain that no matching doctors were found and offer to clear filters.
- Error: show a retry action without exposing internal errors.

#### Screen 2 — AI Specialty Assistant

**Purpose:** Help users choose a specialty without presenting a diagnosis.

Suggested layout:

- Heading: `Not sure which specialist to consult?`
- Short explanation of what the assistant can and cannot do.
- Text area: `Describe your concern in a few words`.
- Submit action: `Suggest a Specialty`.
- Disclaimer displayed before or beside the action.
- Result area with suggested specialty, short reason, and action `Find Doctors`.
- Manual search option always remains available.

Safety state:

- If urgent/emergency indicators are detected, show clear guidance to seek urgent medical care or contact local emergency services. Do not show an ordinary specialty suggestion as a substitute for urgent care.

#### Screen 3 — Doctor Search Results

**Purpose:** Help users review search matches.

Suggested layout:

- Search summary at top.
- Filter/sort controls.
- Result count, if available.
- Doctor cards in a responsive grid/list.
- Pagination or load-more behavior.
- Compare selection, if comparison is enabled.

Do not display unavailable fields as fabricated values. Use `Not provided` or omit them.

#### Screen 4 — Doctor Profile

**Purpose:** Present enough reliable information for a patient to decide whether to request an appointment.

Suggested sections:

1. Doctor identity and specialty.
2. Verification status and explanatory text.
3. Qualifications and professional experience.
4. Consultation type and fee.
5. Clinic/hospital details.
6. Map and written address.
7. Availability calendar/slots.
8. Primary action: `Request Appointment`.

Show a clear message if the doctor does not currently have bookable availability.

#### Screen 5 — Compare Doctors

**Purpose:** Present a side-by-side factual comparison.

- Show only the doctors selected by the user.
- Use the same comparison fields for each doctor.
- Use `Not provided` for missing data.
- Provide a clear way to remove a doctor or open the profile.
- On mobile, use stacked cards or a horizontally scrollable comparison region with accessible labels.

#### Screen 6 — Appointment Booking

**Purpose:** Collect the minimum information needed to request a slot.

Suggested steps:

1. Confirm doctor and clinic.
2. Choose consultation type if supported.
3. Choose a date.
4. Choose an available slot.
5. Review details.
6. Submit request.

After submission, display:

- Booking reference.
- Doctor name.
- Requested date/time.
- Status: `Pending confirmation` unless the doctor has already accepted.
- Message that an email acknowledgement will be sent, only if email notification is configured.

If the slot becomes unavailable during submission, explain the conflict and refresh availability.

#### Screen 7 — My Appointments

**Purpose:** Let patients track appointment requests.

- Tabs or filters for Pending, Confirmed, Declined, Cancelled, and Completed (only statuses actually supported).
- Appointment card with doctor, date/time, clinic, booking reference, and status.
- Details action.
- Cancel/reschedule action only when allowed by business rules.
- Clear empty state for users with no appointments.

#### Screen 8 — Doctor Appointment Management

**Purpose:** Allow doctors to respond to their assigned requests.

- List of pending requests.
- Patient information limited to what is needed.
- Appointment date/time and clinic.
- Accept and Decline actions.
- Confirmation before changing status.
- Status history or timestamp.

Only authenticated doctors assigned to the appointment can take these actions.

#### Screen 9 — Admin Verification Queue

**Purpose:** Allow authorized reviewers to process credential submissions.

- List pending submissions.
- Doctor profile and submitted registration details.
- Verification source and evidence/reference fields.
- Actions: Mark Verified, Unable to Verify, Reject, Request More Information, according to the implemented workflow.
- Required reason/source and audit record for status changes.

Do not expose this screen or its data to patients or ordinary doctors.

### 8.4 Reusable UI components

Suggested components; adapt naming to the repository:

- `DoctorSearchForm`
- `LocationInput`
- `SpecialtySelect`
- `DoctorFilterPanel`
- `DoctorCard`
- `DoctorList`
- `VerificationStatus`
- `DoctorProfileHeader`
- `QualificationList`
- `ClinicLocationCard`
- `ClinicMap`
- `AvailabilityCalendar`
- `TimeSlotPicker`
- `AppointmentSummary`
- `AppointmentStatusBadge`
- `AIRecommendationPanel`
- `DoctorComparisonTable`
- `EmptyState`
- `ErrorState`
- `LoadingSkeleton`

Create shared components only when they fit the existing design system.

### 8.5 Visual direction

Use the existing Medicare AI design tokens and component system. Do not invent a new brand palette if the repository already defines one.

Design qualities:

- Clean healthcare interface.
- Clear typography hierarchy.
- Comfortable spacing.
- Calm and restrained color use.
- Strong readability for doctor and booking details.
- Consistent buttons, inputs, cards, status labels, and dialogs.
- Visible focus and accessible control labels.

Verification and appointment status must use both text and visual styling. Do not rely on color alone.

---

## 9. Security, Privacy, and Safety Requirements

### 9.1 Authentication and authorization

- Use the existing application authentication system.
- Protect patient-specific appointment endpoints.
- Protect doctor-only appointment decision endpoints.
- Protect admin verification and doctor-management endpoints.
- Enforce authorization on the backend for every protected action.
- Do not trust role information supplied only by the browser.

### 9.2 Data protection

- Keep private doctor and patient fields out of public DTOs.
- Do not expose patient records to other patients.
- Do not expose registration documents or internal verification notes publicly.
- Use TLS for network communication.
- Keep secrets in server-side environment variables or a secrets manager.
- Avoid logging full patient concerns, private contact details, tokens, or sensitive medical information.
- Define data retention and deletion rules before production launch.

### 9.3 AI safety

- AI recommendation is not diagnosis or treatment.
- Use a controlled specialty catalog.
- Validate AI output against the catalog.
- Handle prompt injection and malformed outputs as untrusted input.
- Apply rate limits and input-length limits.
- Avoid storing raw prompts unless necessary and disclosed.
- Provide a safe fallback when AI fails.
- Clearly route urgent symptoms to urgent medical care rather than routine booking guidance.

### 9.4 Email security

- SMTP credentials are backend-only.
- Do not include unrestricted action links in email.
- Use authenticated app pages for doctor decisions.
- Escape all dynamic HTML content.
- Minimize personal and health information in messages.
- Record delivery outcomes without retaining unnecessary message content.

### 9.5 Abuse prevention

- Rate-limit public search and AI endpoints where appropriate.
- Rate-limit appointment creation to reduce spam.
- Validate doctor IDs, slot IDs, and patient ownership.
- Prevent enumeration of private appointment IDs.
- Sanitize user-generated profile and review text.
- Add moderation before public reviews are enabled.

---

## 10. Non-Functional Requirements

| Area | Requirement |
|---|---|
| Performance | Search and profile endpoints should respond quickly under expected student-project/demo load; measure actual performance rather than claiming a fixed SLA. |
| Reliability | A temporary email or AI outage must not make core doctor search or saved bookings unusable. |
| Scalability | Use indexed database queries and pagination; avoid loading every doctor record into the browser. |
| Accessibility | Support keyboard navigation, semantic labels, visible focus, readable contrast, and screen-reader-friendly status text. |
| Responsiveness | Support mobile, tablet, and desktop screen sizes. |
| Maintainability | Separate controllers, services, DTOs, database access, and integrations according to the existing project conventions. |
| Observability | Log safe request/error metadata and track booking/notification outcomes. |
| Data integrity | Use foreign keys, constraints, validated state transitions, and concurrency-safe booking. |
| Security | Enforce server-side authorization, input validation, secret management, and minimum data access. |
| Localization | Keep user-facing text ready for localization; display date/time in the appropriate user or clinic timezone. |

---

## 11. Phase Plan and Delivery Roadmap

Implement in small, verifiable phases. Do not start AI, maps, or email before the core doctor and appointment data model is stable.

### Phase 0 — Repository Audit and Foundation

**Goal:** Understand the current Medicare AI codebase and prepare the feature safely.

Tasks:

- Inspect repository structure and current frontend/backend frameworks.
- Identify existing auth, user roles, API patterns, database schema, and UI design system.
- Find existing doctor, clinic, appointment, and notification code before adding new modules.
- Confirm whether FastAPI and Gemini are already integrated.
- Confirm current environment-variable and deployment setup.
- Write an implementation gap report mapping existing code to this specification.
- Decide whether AI should use existing NestJS integration or a separate FastAPI service.

Deliverables:

- Repository audit summary.
- Existing-feature vs missing-feature checklist.
- Confirmed implementation architecture.
- Database migration plan.

Exit criteria:

- No duplicate service or database architecture is planned.
- Required secrets and integration dependencies are identified.

### Phase 1 — Doctor Directory and Search

**Goal:** Make real, stored doctor records discoverable.

Tasks:

- Create or adapt doctor and specialty tables.
- Add doctor-to-specialty relationships.
- Add public profile status and public/private field separation.
- Build doctor search API.
- Build specialty list API.
- Build Discover Doctors page and doctor cards.
- Add search by name, specialty, and city.
- Add pagination and empty/error/loading states.
- Add unit and API integration tests.

Deliverables:

- Working doctor directory.
- Search and filters.
- Public doctor result DTO.

Exit criteria:

- Search returns only valid published records.
- No fabricated records are used outside clearly labeled test/demo fixtures.
- Private fields are not exposed.

### Phase 2 — Doctor Profile and Verification Workflow

**Goal:** Display complete public profiles and controlled credential-review status.

Tasks:

- Build doctor profile API and page.
- Add qualifications and clinic relationships.
- Add controlled verification statuses and verification history.
- Build admin verification queue or adapt existing admin tooling.
- Add audit logging for verification changes.
- Document manual verification procedure.
- Research official registry integration access separately before implementing automation.

Deliverables:

- Doctor profile page.
- Verification status display.
- Admin/reviewer workflow.

Exit criteria:

- Only authorized reviewers can change status.
- Every status change has an audit trail.
- The UI never falsely labels a doctor as verified.

### Phase 3 — Appointment Availability and Booking

**Goal:** Let patients submit appointment requests safely.

Tasks:

- Define clinic and doctor availability model.
- Build availability API.
- Build calendar and slot picker.
- Implement appointment creation API.
- Add transactional/concurrency-safe slot reservation logic.
- Add appointment state machine.
- Build booking review and success screens.
- Build My Appointments page.
- Add patient ownership and doctor assignment authorization.
- Add tests for double booking and invalid state transitions.

Deliverables:

- Working appointment request flow.
- Patient appointment history.
- Reliable slot conflict handling.

Exit criteria:

- Successful requests are persisted correctly.
- Two simultaneous requests cannot both reserve the same exclusive slot.
- Patients can only see their own appointments.

### Phase 4 — Email Notifications

**Goal:** Notify patients and doctors about booking events.

Tasks:

- Configure Nodemailer in the backend.
- Configure SMTP through environment variables.
- Create responsive, accessible email templates with plain-text alternatives.
- Send doctor and patient request-created emails after booking commit.
- Send patient accepted/declined emails after a valid doctor decision.
- Store notification-event status.
- Add idempotency and bounded retry handling.
- Add a test SMTP transport or provider sandbox for development.
- Document Gmail SMTP limitations and production provider migration steps.

Deliverables:

- Email notification service.
- Event templates.
- Notification delivery status tracking.

Exit criteria:

- Correct messages are sent for each supported event.
- Email failure does not delete a booking.
- Credentials remain server-side.
- Retried events do not cause duplicate messages.

### Phase 5 — AI Specialty Recommendation

**Goal:** Offer optional AI-based specialty suggestions.

Tasks:

- Confirm Gemini integration and secret handling.
- Define approved specialty catalog and model prompt/output schema.
- Implement NestJS-to-AI-service communication.
- Use FastAPI only if required by the existing architecture.
- Validate model responses and specialty IDs.
- Add safety disclaimer and urgent-care fallback behavior.
- Add input length limits and rate limiting.
- Build AI Specialty Assistant UI.
- Add tests for malformed responses, ambiguous input, outages, and unsafe claims.

Deliverables:

- AI recommendation endpoint.
- Recommendation UI.
- Validated non-diagnostic response flow.

Exit criteria:

- AI only suggests approved specialties.
- AI does not generate doctors or availability.
- Ordinary doctor search continues to work when AI is unavailable.

### Phase 6 — Clinic Maps and Doctor Comparison

**Goal:** Improve decision-making with location and side-by-side comparison.

Tasks:

- Validate clinic address and coordinate data.
- Integrate OpenStreetMap-compatible map rendering.
- Show clinic markers and written addresses.
- Add map attribution and check tile-provider usage rules.
- Build compare selection and comparison view.
- Show only factual fields with missing-data labels.
- Add responsive mobile comparison behavior.

Deliverables:

- Clinic map view.
- Doctor comparison experience.

Exit criteria:

- Valid coordinates map to the intended clinic.
- Missing location data does not break the profile.
- Comparison uses consistent fields and does not fabricate rankings.

### Phase 7 — Hardening, QA, and Release

**Goal:** Prepare a stable release of the module.

Tasks:

- Run complete unit, integration, and end-to-end test suites.
- Test role boundaries and unauthorized access.
- Test double-booking scenarios.
- Test AI and email outage behavior.
- Review database indexes and slow queries.
- Check responsive layouts and accessibility.
- Review logging for sensitive information.
- Verify environment variables and deployment configuration.
- Prepare user/admin documentation.
- Run a demo using clearly labeled test data.

Deliverables:

- QA report.
- Deployment checklist.
- Updated technical documentation.
- Demo-ready Doctor Intelligence module.

Exit criteria:

- Critical user journeys pass.
- No known critical authorization or booking-integrity defects remain.
- External integrations are clearly labeled as connected, manual, demo-only, or unavailable.

### 11.1 Phase dependency overview

```mermaid
flowchart TD
    P0[Phase 0: Repository Audit] --> P1[Phase 1: Doctor Search]
    P1 --> P2[Phase 2: Profiles and Verification]
    P1 --> P3[Phase 3: Appointment Booking]
    P3 --> P4[Phase 4: Email Notifications]
    P1 --> P5[Phase 5: AI Specialty Recommendation]
    P2 --> P6[Phase 6: Maps and Comparison]
    P3 --> P6
    P4 --> P7[Phase 7: QA and Release]
    P5 --> P7
    P6 --> P7
```

Phases may overlap only when their dependencies are stable and the repository's team capacity allows it. The phase order is a recommended delivery order, not a fixed calendar estimate.

---

## 12. Testing Strategy

### 12.1 Unit tests

Test isolated business rules:

- Search filter normalization.
- Public/private field mapping.
- Verification state transitions.
- Appointment state transitions.
- Slot availability and conflict checks.
- AI response schema validation.
- Email template rendering and escaping.
- Notification idempotency logic.

### 12.2 Integration tests

Test connected components:

- NestJS doctor API with test database.
- Search filters against seeded test records.
- Booking transaction and conflict behavior.
- Doctor authorization on appointment decisions.
- Verification audit records.
- AI service integration using a mocked Gemini response.
- Email integration using a test transport or provider sandbox.

### 12.3 End-to-end tests

Minimum end-to-end journeys:

1. Patient searches for a doctor and opens the profile.
2. Patient filters by specialty and city.
3. Patient uses AI suggestion and continues to search.
4. Patient requests an available appointment.
5. Patient sees the request under My Appointments.
6. Doctor signs in and accepts the request.
7. Patient sees Confirmed status.
8. Patient and doctor receive the corresponding emails in a test environment.
9. Admin reviews a credential submission and changes its status.
10. Unauthorized user cannot access another patient's appointment or change verification status.

### 12.4 Critical negative tests

- Search returns no doctors.
- Doctor is unpublished or suspended.
- AI service times out or returns invalid JSON.
- AI returns a specialty ID not in the catalog.
- Slot is taken between display and submission.
- Two patients submit the same slot simultaneously.
- Patient attempts to access another patient's appointment.
- Doctor attempts to decide another doctor's appointment.
- Patient attempts to call an admin verification endpoint.
- SMTP server is unavailable.
- Same notification event is processed twice.
- Public profile request attempts to retrieve private fields.

---

## 13. Observability and Operational Behavior

Track safe operational events such as:

- Search request count and response time.
- Search error rate.
- AI request success/failure and latency, without logging raw sensitive concern text by default.
- Appointment creation success/conflict/failure counts.
- Appointment status transitions.
- Email attempts, success/failure, and retry count.
- Admin verification state changes.

Do not log passwords, access tokens, SMTP credentials, full private patient details, or unnecessary medical information.

For a booking, preserve the appointment record as the source of truth even if an email provider is unavailable. Provide a notification status or operational log for support to identify delivery problems.

---

## 14. Configuration and Environment Variables

Use the existing configuration system. These are illustrative variable names only.

```env
# Database / Supabase — use the existing repository configuration
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# AI — keep keys server-side
GEMINI_API_KEY=
AI_SERVICE_BASE_URL=

# Email — demo SMTP configuration
MAIL_HOST=smtp.gmail.com
MAIL_PORT=465
MAIL_SECURE=true
MAIL_USER=
MAIL_PASSWORD=
MAIL_FROM_NAME=Medicare AI

# Application
APP_BASE_URL=
API_BASE_URL=
```

Rules:

- Do not add variables that are unnecessary for the actual architecture.
- Never expose service-role keys, Gemini keys, or SMTP credentials in `NEXT_PUBLIC_*` variables.
- Provide `.env.example` with blank placeholders only.
- Validate required configuration at application startup.
- Keep separate credentials for local development, staging, and production.

---

## 15. Definition of Done

A feature is complete only when all applicable conditions are met:

- User story and acceptance criteria are implemented.
- UI supports loading, empty, error, and success states.
- Backend validates input and enforces authorization.
- Data is persisted with appropriate constraints.
- Private data is not exposed in public responses.
- Unit and integration tests are added.
- Critical end-to-end behavior is tested.
- Error messages are user-friendly and do not reveal internals.
- Accessibility and responsive behavior are reviewed.
- Environment variables are documented without secrets.
- Relevant README/API documentation is updated.
- External integrations are honestly described as active, manual, demo-only, or not yet connected.

---

## 16. Open Decisions and Assumptions

These items must be confirmed during Phase 0 or before their related feature is released.

| Decision | Current proposed assumption | Confirmation required |
|---|---|---|
| Existing auth provider | Reuse the repository's authentication system | Inspect repository |
| Database access pattern | NestJS owns privileged data access; Supabase/PostgreSQL stores records | Inspect current implementation and RLS policies |
| FastAPI requirement | Optional; use only if current architecture requires a separate Python AI service | Inspect existing AI service |
| Gemini model/configuration | Use the project's configured supported Gemini model | Verify available model and API configuration when implementing |
| Doctor data source | Admin-managed records and/or doctor-submitted profiles | Define who can onboard doctors and how records are reviewed |
| Official credential registry | Manual review first; automated registry access only after approval/access is confirmed | Verify registry API, permissions, and terms |
| Appointment model | Requests are pending until the doctor accepts | Confirm clinic operating rules and cancellation policy |
| Availability source | Doctor/admin-maintained slots in the database | Decide who owns slot maintenance and timezone rules |
| Email provider | Gmail SMTP for demo only | Confirm account eligibility, SMTP access, limits, and production alternative |
| Map rendering library | Reuse current package; otherwise evaluate Leaflet or equivalent | Inspect dependencies and tile-provider rules |
| Doctor reviews | Optional; not required for first release | Define moderation, eligibility, and anti-abuse rules before enabling |
| Online consultation | Not included by default | Add separate scope if needed |
| Payments | Not included | Add separate scope if needed |

---

## 17. Suggested Build Order for a Coding Agent

When asked to implement this module, follow this sequence:

1. Audit the repository and report what already exists.
2. Map this specification to existing files, modules, routes, tables, and components.
3. Propose the smallest implementation plan that fits the current architecture.
4. Implement or adapt database migrations and backend DTOs/services first.
5. Implement doctor search and public profile APIs.
6. Implement the corresponding UI and verify real database results.
7. Implement appointment availability and concurrency-safe booking.
8. Implement patient appointment history and doctor decision permissions.
9. Implement email notifications only after booking persistence works.
10. Implement verification workflow and audit trail.
11. Implement AI specialty suggestions with strict output validation and safety behavior.
12. Implement maps and comparison.
13. Add tests, run lint/type checks/build, and fix regressions.
14. Update README, `.env.example`, and API documentation.
15. Report completed, partially completed, demo-only, and unimplemented items separately.

### Required final implementation report from the coding agent

At the end of implementation, report:

- Existing features discovered.
- Features newly implemented.
- Features partially implemented.
- Features not implemented and why.
- Database migrations added.
- API routes added or changed.
- Environment variables required.
- Tests run and their results.
- External integrations that are live versus mocked/manual/demo-only.
- Any security, privacy, or deployment steps still required.

---

## 18. Final Product Summary

Doctor Intelligence is a doctor discovery and appointment-request module with seven main capabilities:

1. **Doctor Search and Discovery** — find published doctors using name, specialty, and location.
2. **AI Specialty Recommendation** — use Gemini to suggest a possible specialty from a patient's description, without diagnosing.
3. **Doctor Profile and Verification** — present professional information and an honest credential-review status.
4. **Doctor Comparison** — compare factual information such as specialty, experience, fees, location, and availability.
5. **Appointment Booking** — request a slot with server-side validation and double-booking protection.
6. **Clinic Maps** — show clinic locations using OpenStreetMap-compatible map data.
7. **Email Notifications** — notify doctors and patients about booking requests and decisions using a backend email service.

**Proposed core stack:** Next.js + React, NestJS, Supabase/PostgreSQL, Gemini API, optional FastAPI, OpenStreetMap, Nodemailer, and Gmail SMTP for demo/early testing.

**Core trust principle:** The database and approved verification processes are the source of truth. AI assists with specialty discovery but must never invent doctors, credentials, clinic details, or available appointment slots.
