# Medicare AI 2.0 --- Medicine Intelligence

## Product Requirements, Architecture, UX Design, and Delivery Plan

**Document type:** Product and engineering specification\
**Module:** Medicine Intelligence\
**Platform:** Medicare AI 2.0\
**Primary market:** India\
**Status:** Proposed implementation specification\
**Audience:** Product managers, UI/UX designers, frontend and backend
engineers, AI coding agents, QA engineers

------------------------------------------------------------------------

## 1. Document purpose

This document defines a complete, implementation-oriented specification
for the Medicine Intelligence module in Medicare AI 2.0. It combines:

1.  Product Requirements Document (PRD)
2.  Functional and non-functional requirements
3.  User journeys and feature behaviour
4.  UX and UI design specification
5.  Technical architecture
6.  Data model and API contract proposal
7.  Privacy, security, and healthcare safety requirements
8.  Development phases, milestones, and acceptance criteria
9.  Testing and release checklist

An AI coding agent should read this document before changing the
repository. It must inspect the existing codebase, reuse established
patterns, and avoid replacing working project architecture without a
clear reason.

## 2. Product overview

Medicine Intelligence is a patient-facing medicine discovery,
information, and medication-management module.

It helps users:

-   Search for medicines by brand name, generic name, or active
    ingredient.
-   Understand medicine information using traceable sources.
-   Compare medicine records based on ingredients, strength, and dosage
    form.
-   Upload a prescription and review extracted medicine details.
-   Maintain a personal list of medicines.
-   Create reminders based on instructions confirmed by the user or a
    healthcare professional.
-   Find official medicine price information.
-   Discover nearby pharmacies where location data is available.

### 2.1 Product vision

Make medicine information easier to find and understand while keeping
patients in control and making source quality, uncertainty, and safety
limitations visible.

### 2.2 Product principles

1.  **Patient safety first:** The module informs and organizes; it does
    not diagnose, prescribe, or independently change treatment.
2.  **Source transparency:** Medicine facts must identify their source
    and, where available, the last-updated date.
3.  **Human confirmation:** OCR-extracted prescription details must be
    reviewed and confirmed before being saved as a medication schedule.
4.  **No fabricated data:** AI must not invent medicine names,
    ingredients, dosages, prices, availability, or clinical warnings.
5.  **Privacy by design:** Prescription documents and medication
    histories are sensitive personal data.
6.  **India-aware data:** Prefer appropriate Indian official sources for
    Indian regulatory and price information. International datasets may
    supplement but must be labelled with their geographic limitations.
7.  **Progressive delivery:** Build a reliable medicine catalogue and
    information experience before advanced clinical decision-support
    features.

## 3. Goals and non-goals

### 3.1 Goals

-   Provide reliable medicine search and detail pages.
-   Normalize medicine names and distinguish products by ingredient,
    strength, and dosage form.
-   Help users compare medicine records without implying automatic
    interchangeability.
-   Extract candidate text from prescription files and let users confirm
    it.
-   Let authenticated users maintain private medication records and
    reminders.
-   Link users to official price-information resources.
-   Provide a pharmacy-location discovery experience when suitable
    location data is available.
-   Reuse the existing Medicare AI stack wherever practical.

### 3.2 Non-goals for the initial release

-   Diagnosing medical conditions.
-   Recommending a medicine or treatment.
-   Generating or changing doses, frequency, or treatment duration.
-   Recommending that a user stop, start, or substitute a medicine.
-   Guaranteeing medicine stock or real-time pharmacy inventory.
-   Claiming a medicine is safe for a particular patient based only on
    AI output.
-   Providing a production-grade drug interaction checker without a
    validated clinical data source and appropriate clinical governance.
-   Scraping third-party websites in ways that violate terms or access
    restrictions.
-   Treating US medicine datasets as a complete or authoritative Indian
    product catalogue.

## 4. Users and roles

### 4.1 Patient / authenticated user

Can search public medicine information, view details, compare records,
upload a prescription, confirm extracted details, manage their own
medicine list and reminders, and view price or pharmacy resources.

### 4.2 Guest user

Can access public medicine search and public medicine information if the
product owner enables guest access. Cannot access personal
prescriptions, medication records, or reminders.

### 4.3 Administrator / content manager

Can manage catalogue records, review data imports, correct source
metadata, deactivate incorrect entries, and review audit events.
Administrative permissions must be restricted.

### 4.4 Healthcare professional

A future role may review or confirm patient medication information. Do
not assume this role exists in the current repository. It requires a
separate authorization and verification workflow.

## 5. Feature requirements

Priority definitions:

-   **P0:** Required for the first usable release.
-   **P1:** Important follow-up capability.
-   **P2:** Later capability requiring additional data, integrations, or
    governance.

### 5.1 Smart medicine search --- P0

**User story:** As a user, I want to search by medicine name or
ingredient so that I can find the relevant medicine record.

**Inputs:** - Brand or product name - Generic name - Active ingredient -
Optional strength - Optional dosage form

**Expected behaviour:** 1. User enters a query. 2. Frontend calls the
backend search endpoint. 3. Backend searches the local normalized
catalogue. 4. Backend may query an approved external source when
configured. 5. Results are normalized and deduplicated. 6. Results are
returned with source and geographic scope. 7. Frontend displays clear
product distinctions.

**Result fields:** - Display name - Brand name, if applicable - Generic
name - Active ingredient(s) - Strength - Dosage form - Manufacturer,
only when sourced - Source name - Last updated date, when available -
Data completeness / verification status

**Acceptance criteria:** - Search supports partial and case-insensitive
matching. - Different strengths and forms are not silently merged. -
Empty, loading, error, and no-results states are implemented. - Results
do not contain fabricated fields. - Search results are paginated or
bounded.

### 5.2 Medicine information page --- P0

**User story:** As a user, I want to view structured information about a
medicine and understand where it came from.

**Sections:** - Overview - Brand and generic names - Active ingredients
and strengths - Dosage form - Approved or sourced uses, where
available - Side effects, where supported by the source - Warnings and
precautions, where supported - Storage information, where supported -
Source, geographic scope, and update date

**Rules:** - Do not infer missing clinical facts. - Label information
that is unavailable. - Distinguish product-specific information from
ingredient-level information. - Do not turn general label information
into personalized medical advice.

**Acceptance criteria:** - Every clinical information section has source
metadata. - Missing fields display "Information not available from the
selected source." - The page includes a clear medical-information
disclaimer. - Users can navigate back to search results without losing
context.

### 5.3 Generic / product comparison --- P0

**User story:** As a user, I want to compare two medicine records so I
can understand their similarities and differences.

**Comparison dimensions:** - Active ingredients - Strength - Dosage
form - Route, if sourced - Brand / generic designation - Manufacturer,
if sourced - Source and geographic scope

**Rules:** - Compare factual attributes only. - Show exact matches and
differences. - Do not label products "equivalent," "safe substitute," or
"interchangeable" unless a validated authoritative source and approved
clinical workflow support that claim. - Tell users to confirm
substitutions with a pharmacist or prescriber.

**Acceptance criteria:** - User can select two records. - Differences
are visually easy to identify. - Missing data is shown as unknown, not
treated as a match. - A substitution caution is visible.

### 5.4 Medicine safety information --- P1

**Initial scope:** - Display source-backed warnings and
contraindications. - Display source-backed side-effect information. -
Detect duplicate active ingredients within a user's saved medicine list
only when ingredient mappings are sufficiently reliable. - Display a
caution to consult a pharmacist or prescriber.

**Future scope:** - Drug-drug interaction checks only after selecting a
validated, licensed or otherwise permitted interaction dataset and
clinical governance process.

**Rules:** - Do not ask a general-purpose LLM to independently determine
clinical interactions. - Do not present a "safe" result merely because
no interaction was found. - Clearly show dataset coverage limitations
and source date. - Duplicate-ingredient alerts are informational and
require confirmation of ingredient identity and product strength.

**Acceptance criteria:** - Alerts include the reason and source. -
Uncertain ingredient mappings do not trigger definitive warnings. - The
UI never guarantees that a combination is safe.

### 5.5 Prescription scanner --- P1

**User story:** As a user, I want to upload a prescription and review
extracted medicine details so I can organize my medication information.

**Supported input:** PDF, PNG, and JPEG, subject to configured file-size
and security limits.

**Workflow:** 1. User selects or captures a prescription. 2. Frontend
validates file type and size. 3. Backend checks authentication and
authorization. 4. File is stored in a private storage location. 5. AI
service / OCR extracts text. 6. Parser identifies candidate medicine
names, strengths, and written instructions. 7. The system displays
extracted candidates with confidence or review status when available. 8.
User checks the original prescription and confirms or edits each field.
9. Only confirmed data can be added to the user's medication list. 10.
Original file and extracted data remain protected by access controls and
retention policy.

**Critical rules:** - OCR output is untrusted and may be wrong,
especially for handwriting. - Never automatically convert uncertain
handwriting into a medication schedule. - Never invent missing dose,
frequency, route, or duration. - If an instruction is unclear, mark it
"Needs professional confirmation." - Preserve a link to the original
document for user review.

**Acceptance criteria:** - Upload is private and authenticated. -
Unsupported files are rejected safely. - OCR failure has a recoverable
error state. - Extracted fields require explicit user confirmation. - No
reminder is created from unconfirmed OCR output.

### 5.6 My Medicines --- P1

**User story:** As a user, I want to keep a private list of medicines
and the instructions I have confirmed.

**Record fields:** - User ID - Linked medicine catalogue record, if
matched - User-entered medicine name if no catalogue match exists -
Prescription reference, optional - User-confirmed instructions - Start
date, optional - End date, optional - Status: active, paused, completed,
archived - Created and updated timestamps

**Rules:** - A user-entered record must not be presented as clinically
verified. - Do not infer or prescribe dose and duration. - Users must be
able to correct and remove their own records. - Access must be
restricted to the owner and authorized roles.

### 5.7 Medicine reminders --- P1

**User story:** As a user, I want reminders based on instructions I have
confirmed.

**Expected behaviour:** - User enters or confirms reminder times. - User
selects reminder days and optional date range. - Backend stores the
schedule and timezone. - A scheduler or notification mechanism triggers
reminders. - User can mark a reminder as taken, skipped, or missed. -
User can edit or disable reminders.

**Rules:** - The application does not decide the dose or schedule. -
Reminder status is not proof that a medicine was taken. - Notifications
must avoid exposing sensitive medicine details on a lock screen unless
the user explicitly opts in. - Do not promise delivery when
push/email/SMS infrastructure is not configured.

**Acceptance criteria:** - Timezone handling is tested. - Duplicate
reminder jobs are prevented. - Users can disable reminders. -
Notification delivery failures are logged without exposing sensitive
data.

### 5.8 Official medicine price information --- P1

**User story:** As a user in India, I want to check official price
information for a medicine.

**Initial implementation:** - Provide a clearly labelled link to the
NPPA Pharma Sahi Daam resource. - Show locally stored price data only if
obtained from a permitted, reliable source with update metadata. -
Identify whether a displayed amount is an official ceiling price,
sourced retail price, or another price type. - Do not imply that an
official ceiling price is the exact price at every pharmacy.

**Rules:** - Do not assume NPPA provides a public API. - Do not scrape a
portal without permission. - Do not invent current prices. - Show source
and effective / update date when available.

### 5.9 Nearby pharmacy finder --- P2

**User story:** As a user, I want to discover pharmacies near a selected
location.

**Initial behaviour:** - Ask for location permission only when needed. -
Allow manual city / locality search as an alternative. - Query a
permitted pharmacy location dataset or map provider. - Display pharmacy
name, location, and navigation link when available.

**Limitations:** - Map presence does not confirm that a pharmacy is
open. - Map presence does not confirm stock. - Live inventory requires a
direct pharmacy integration. - Follow map tile and geocoding provider
terms and usage limits.

## 6. User journeys

### 6.1 Search and view medicine

1.  User opens Medicine Intelligence.
2.  User searches for a medicine.
3.  System returns matching catalogue records.
4.  User selects a specific strength and dosage form.
5.  System displays source-backed information.
6.  User can compare the record or save it to My Medicines.

### 6.2 Upload and confirm a prescription

1.  User opens Prescription Scanner.
2.  User uploads a prescription.
3.  System validates and stores the file privately.
4.  OCR extracts candidate text.
5.  User reviews the original and extracted fields.
6.  User corrects or rejects uncertain fields.
7.  User confirms selected fields.
8.  Confirmed entries are saved to My Medicines.
9.  User may manually create reminders from confirmed instructions.

### 6.3 Create a reminder

1.  User opens a confirmed medicine record.
2.  User chooses "Create reminder."
3.  User enters the schedule from their prescription or professional
    instructions.
4.  System displays a review screen.
5.  User confirms.
6.  Reminder is saved and scheduled.
7.  User can later edit, pause, or delete it.

### 6.4 Compare two medicine records

1.  User searches and selects the first record.
2.  User adds a second record.
3.  System compares sourced attributes.
4.  UI highlights matches, differences, and missing data.
5.  UI displays a warning that comparison does not authorize
    substitution.

## 7. UX / UI design specification

### 7.1 Visual direction

Use the existing Medicare AI design system and inspect the repository
for its actual design tokens before implementation.

If no reusable tokens exist, use this proposed direction:

-   Overall style: modern, calm, trustworthy healthcare product.
-   Layout: responsive desktop-first design that works on mobile.
-   Surfaces: white or neutral backgrounds with restrained cards.
-   Primary action: existing Medicare brand blue.
-   Secondary accent: teal for supportive healthcare information.
-   AI accent: restrained violet.
-   Status colors: use semantic success, warning, and error states only.
-   Typography: reuse the project's current font and type scale.
-   Icons: use the icon library already installed in the repository.
-   Avoid excessive gradients, decorative medical imagery, and crowded
    dashboards.

Do not introduce a new UI library or design system without checking the
existing project dependencies.

### 7.2 Main navigation

Add or reuse a Medicine Intelligence entry in the existing Medicare
navigation.

Suggested page routes (adapt to existing routing conventions):

-   `/medicine-intelligence`
-   `/medicine-intelligence/search`
-   `/medicine-intelligence/medicine/[id]`
-   `/medicine-intelligence/compare`
-   `/medicine-intelligence/prescription-scanner`
-   `/medicine-intelligence/my-medicines`
-   `/medicine-intelligence/reminders`
-   `/medicine-intelligence/pharmacies`

These are proposed routes, not claims about current repository routes.

### 7.3 Screen A --- Medicine Intelligence home

**Header** - Page title: "Medicine Intelligence" - Supporting text:
"Understand your medicines and manage your medication information." -
Main medicine search field - Search button

**Quick action cards** - Search medicines - Scan prescription - My
Medicines - Medicine reminders - Compare medicines - Check official
prices

**Additional content** - Recently viewed medicines, if available. -
User's next reminders, if configured. - Source and safety notice.

### 7.4 Screen B --- Search results

**Desktop layout** - Main content area with results. - Optional filter
sidebar. - Search field remains visible.

**Filters** - Ingredient - Strength - Dosage form - Brand / generic -
Source / region, where relevant

**Medicine result card** - Display name - Generic / brand label - Active
ingredients - Strength - Dosage form - Source indicator - "View details"
action - "Compare" action

Do not show fake ratings, availability, stock, or price.

### 7.5 Screen C --- Medicine detail

Recommended information hierarchy:

1.  Medicine name and product identity.
2.  Brand / generic information.
3.  Active ingredients, strength, and dosage form.
4.  Source and last-updated metadata.
5.  Overview.
6.  Uses and label information, if available.
7.  Side effects.
8.  Warnings and precautions.
9.  Storage information.
10. Compare / save actions.
11. Medical information disclaimer.

Use accordions for long information sections on mobile.

### 7.6 Screen D --- Compare medicines

-   Two medicine selectors.
-   Side-by-side comparison on desktop.
-   Stacked comparison on mobile.
-   Highlight differences.
-   Show missing information as unknown.
-   Display a persistent substitution caution.

### 7.7 Screen E --- Prescription scanner

States required: - Empty upload state - File selected - Uploading -
Processing - Extraction complete - Needs review - OCR failed -
Unsupported file - Confirmation complete

Display the original prescription beside extracted fields on desktop. On
mobile, provide a clear switch between document preview and extracted
fields.

Every extracted field should have an editable value and an explicit
confirmation state.

### 7.8 Screen F --- My Medicines and reminders

-   Active medicine list
-   Completed / archived list
-   Medicine name and user-confirmed instructions
-   Prescription source link, if present
-   Reminder status
-   Edit / archive / delete controls
-   Empty state with "Add medicine"

Keep sensitive details out of public profile pages and unsecured URLs.

### 7.9 Accessibility and responsive behaviour

-   Support keyboard navigation.
-   Use semantic labels for inputs.
-   Provide visible focus states.
-   Maintain sufficient color contrast.
-   Do not communicate safety status through color alone.
-   Support screen readers for form errors and status changes.
-   Make touch targets usable on mobile.
-   Test narrow screens, tablet, and desktop.

## 8. Technical architecture

### 8.1 Existing Medicare stack to reuse

The known project setup describes:

-   Next.js web application on port `12000`
-   NestJS API on port `12001`
-   Python FastAPI AI service on port `8000`
-   Supabase for project authentication, database, and storage
-   Gemini API for configured AI features
-   Internal AI service protected by `INTERNAL_SERVICE_TOKEN`

Confirm actual packages, modules, environment variables, and service
boundaries in the repository before implementation.

### 8.2 Proposed high-level architecture

``` text
Patient
  |
  v
Next.js / React Web App (12000)
  |
  | HTTPS / same-origin backend rewrite
  v
NestJS API (12001)
  |
  +------------------------+
  |                        |
  v                        v
Supabase                FastAPI AI Service (8000)
  |                        |
  +-- PostgreSQL           +-- OCR orchestration
  +-- Private Storage      +-- Text extraction
  +-- Auth / RLS           +-- Optional Gemini explanation
  |
  v
Medicine catalogue, user medicines,
prescriptions, reminders, source metadata

External / reference sources:
- Indian official medicine and price resources
- RxNorm, where useful and appropriately labelled
- openFDA, where useful and appropriately labelled
- Permitted pharmacy / map data sources
```

### 8.3 Request flow: medicine search

1.  Next.js calls `GET /medicine-intelligence/medicines?q=...`.
2.  NestJS validates query, pagination, and filters.
3.  NestJS searches the local PostgreSQL catalogue.
4.  If an external source adapter is enabled, NestJS requests
    supplemental data.
5.  Backend normalizes and deduplicates results.
6.  Backend returns source metadata and coverage limitations.
7.  Next.js renders results.

The browser must not receive service-role keys, Gemini secrets, or
internal service tokens.

### 8.4 Request flow: prescription OCR

1.  Authenticated frontend requests an upload authorization or sends the
    file through the backend.
2.  Backend validates file type, size, ownership, and authorization.
3.  Backend stores the document in a private Supabase Storage bucket.
4.  Backend creates a prescription processing record.
5.  Backend invokes FastAPI using the internal service token.
6.  FastAPI obtains the authorized file or a short-lived signed URL.
7.  OCR extracts text.
8.  Parser produces candidate fields with confidence / review status
    where possible.
9.  Backend stores extraction results as unconfirmed data.
10. Frontend displays the original document and candidate fields.
11. User confirms or edits fields.
12. Backend saves only confirmed medication records.

Never expose a permanent public URL for a prescription.

### 8.5 Request flow: reminders

1.  User creates a reminder from a confirmed medication record.
2.  NestJS validates ownership and schedule fields.
3.  Reminder is saved with timezone information.
4.  A configured scheduler or notification worker identifies due
    reminders.
5.  Notification provider sends the reminder, if configured.
6.  Delivery outcome is recorded.
7.  User can update or disable the reminder.

The repository may not currently contain a scheduler or notification
provider. Inspect before choosing or adding one.

## 9. Proposed API design

Use the existing API prefix, versioning, authentication guards,
validation library, and response conventions. The paths below are
proposals.

### 9.1 Public medicine catalogue

  ------------------------------------------------------------------------------------------------
  Method                  Endpoint                                         Purpose
  ----------------------- ------------------------------------------------ -----------------------
  GET                     `/medicine-intelligence/medicines`               Search catalogue

  GET                     `/medicine-intelligence/medicines/:id`           Get medicine details

  GET                     `/medicine-intelligence/medicines/:id/sources`   Get source metadata

  POST                    `/medicine-intelligence/compare`                 Compare two catalogue
                                                                           records
  ------------------------------------------------------------------------------------------------

Example search query:

``` http
GET /medicine-intelligence/medicines?q=paracetamol&strength=500%20mg&form=tablet&page=1
```

Example response shape:

``` json
{
  "items": [
    {
      "id": "catalogue-record-id",
      "displayName": "Paracetamol 500 mg tablet",
      "brandName": null,
      "genericName": "Paracetamol",
      "ingredients": [
        {
          "name": "Paracetamol",
          "strength": "500 mg"
        }
      ],
      "dosageForm": "tablet",
      "source": {
        "name": "Configured source",
        "region": "IN",
        "lastUpdated": null
      },
      "dataStatus": "source-backed"
    }
  ],
  "page": 1,
  "hasMore": false
}
```

This is a contract example. Do not seed production with fictitious
records presented as real medicines.

### 9.2 User medication records

All endpoints below require authentication and ownership checks.

  -------------------------------------------------------------------------------------------
  Method                  Endpoint                                    Purpose
  ----------------------- ------------------------------------------- -----------------------
  GET                     `/medicine-intelligence/my-medicines`       List current user's
                                                                      records

  POST                    `/medicine-intelligence/my-medicines`       Add a confirmed record

  GET                     `/medicine-intelligence/my-medicines/:id`   Get one owned record

  PATCH                   `/medicine-intelligence/my-medicines/:id`   Update an owned record

  DELETE                  `/medicine-intelligence/my-medicines/:id`   Remove / archive an
                                                                      owned record
  -------------------------------------------------------------------------------------------

### 9.3 Prescription endpoints

  --------------------------------------------------------------------------------------------------------
  Method                  Endpoint                                                 Purpose
  ----------------------- -------------------------------------------------------- -----------------------
  POST                    `/medicine-intelligence/prescriptions`                   Create upload /
                                                                                   processing record

  GET                     `/medicine-intelligence/prescriptions/:id`               Get owned prescription
                                                                                   status

  POST                    `/medicine-intelligence/prescriptions/:id/process`       Start OCR processing

  GET                     `/medicine-intelligence/prescriptions/:id/extractions`   Get candidate extracted
                                                                                   fields

  POST                    `/medicine-intelligence/prescriptions/:id/confirm`       Confirm reviewed fields

  DELETE                  `/medicine-intelligence/prescriptions/:id`               Delete document and
                                                                                   related data under
                                                                                   retention rules
  --------------------------------------------------------------------------------------------------------

### 9.4 Reminder endpoints

  -----------------------------------------------------------------------------------------------
  Method                  Endpoint                                        Purpose
  ----------------------- ----------------------------------------------- -----------------------
  GET                     `/medicine-intelligence/reminders`              List user's reminders

  POST                    `/medicine-intelligence/reminders`              Create reminder

  PATCH                   `/medicine-intelligence/reminders/:id`          Update reminder

  POST                    `/medicine-intelligence/reminders/:id/status`   Mark taken / skipped /
                                                                          missed

  DELETE                  `/medicine-intelligence/reminders/:id`          Disable or delete
                                                                          reminder
  -----------------------------------------------------------------------------------------------

### 9.5 External source endpoints

Do not expose external provider credentials or make the browser call
privileged APIs directly.

  -------------------------------------------------------------------------------------------
  Method                  Endpoint                                    Purpose
  ----------------------- ------------------------------------------- -----------------------
  GET                     `/medicine-intelligence/prices/reference`   Return official price
                                                                      resource links or
                                                                      sourced records

  GET                     `/medicine-intelligence/pharmacies`         Search configured
                                                                      pharmacy location data
  -------------------------------------------------------------------------------------------

## 10. Proposed database model

Use UUID primary keys unless the existing project uses another standard.
Add `created_at` and `updated_at` timestamps where appropriate.

### 10.1 `medicines`

Purpose: normalized medicine catalogue.

Suggested columns:

-   `id`
-   `display_name`
-   `brand_name` nullable
-   `generic_name` nullable
-   `dosage_form` nullable
-   `route` nullable
-   `manufacturer` nullable
-   `source_id`
-   `source_record_id` nullable
-   `region_code`
-   `data_status`
-   `created_at`
-   `updated_at`

### 10.2 `medicine_ingredients`

Purpose: ingredient relationships and strengths.

-   `id`
-   `medicine_id`
-   `ingredient_name`
-   `normalized_ingredient_name`
-   `strength_value` nullable
-   `strength_unit` nullable

### 10.3 `medicine_information`

Purpose: source-backed descriptive information.

-   `id`
-   `medicine_id`
-   `section_type`
-   `content`
-   `source_id`
-   `source_reference` nullable
-   `effective_date` nullable
-   `retrieved_at`
-   `review_status`

### 10.4 `medicine_sources`

Purpose: data provenance.

-   `id`
-   `source_name`
-   `source_url`
-   `region_code`
-   `source_type`
-   `license_or_terms_reference`
-   `retrieved_at`
-   `last_checked_at`

### 10.5 `user_medications`

Purpose: private user medication list.

-   `id`
-   `user_id`
-   `medicine_id` nullable
-   `user_entered_name` nullable
-   `prescription_id` nullable
-   `confirmed_instructions` nullable
-   `start_date` nullable
-   `end_date` nullable
-   `status`
-   `confirmed_at` nullable
-   `created_at`
-   `updated_at`

### 10.6 `prescriptions`

Purpose: private uploaded documents and processing state.

-   `id`
-   `user_id`
-   `storage_path`
-   `file_type`
-   `processing_status`
-   `uploaded_at`
-   `processed_at` nullable
-   `retention_until` nullable

### 10.7 `prescription_extractions`

Purpose: OCR candidate fields, separate from confirmed medication
records.

-   `id`
-   `prescription_id`
-   `field_type`
-   `raw_text`
-   `candidate_value`
-   `confidence` nullable
-   `review_status`
-   `confirmed_value` nullable
-   `reviewed_at` nullable

### 10.8 `medication_reminders`

-   `id`
-   `user_id`
-   `user_medication_id`
-   `schedule_data`
-   `timezone`
-   `start_at` nullable
-   `end_at` nullable
-   `enabled`
-   `created_at`
-   `updated_at`

### 10.9 Optional future tables

-   `medicine_price_records`
-   `pharmacies`
-   `pharmacy_locations`
-   `medicine_interaction_sources`
-   `medicine_interaction_records`
-   `notification_delivery_logs`
-   `admin_audit_logs`

Do not create every optional table in the first migration. Add tables
when their feature is approved and a reliable data source exists.

## 11. Security, privacy, and compliance requirements

Medicine and prescription information can reveal sensitive health
information. Apply strict controls.

### 11.1 Authentication and authorization

-   Use the existing Supabase Auth integration.
-   Require authentication for prescriptions, My Medicines, and
    reminders.
-   Enforce user ownership in NestJS and PostgreSQL Row Level Security.
-   Never rely only on frontend route protection.
-   Use least-privilege service permissions.
-   Restrict administrative operations to authorized roles.

### 11.2 Secrets

-   Keep `SUPABASE_SERVICE_ROLE_KEY`, Gemini API keys, and
    `INTERNAL_SERVICE_TOKEN` server-side only.
-   Never commit `.env` files.
-   Never expose secrets through `NEXT_PUBLIC_` variables.
-   Do not log tokens, signed URLs, prescription contents, or sensitive
    user data.

### 11.3 File security

-   Use private storage buckets.
-   Validate file type and actual file content.
-   Enforce upload size limits.
-   Generate short-lived signed URLs only when needed.
-   Prevent path traversal and unauthorized file access.
-   Consider malware scanning where supported.
-   Define retention and deletion behaviour.
-   Delete derived OCR data when required by the product's deletion
    policy.

### 11.4 AI safety

-   Treat OCR text, user prompts, and external medicine content as
    untrusted input.
-   Do not allow prescription text to act as system instructions.
-   Gemini may explain sourced text in plain language, but must not
    invent missing clinical information.
-   Preserve citations / source references where possible.
-   Avoid sending identifiable patient information to third-party AI
    services unless the service, configuration, legal basis, and privacy
    terms have been reviewed and approved.
-   Do not use a consumer free-tier AI service for identifiable patient
    records by default.

### 11.5 Clinical safety

-   No diagnosis or prescribing.
-   No AI-generated dosage.
-   No automatic substitution advice.
-   No unsupported interaction or allergy safety claims.
-   Clearly identify emergency situations and direct users to
    appropriate urgent care rather than attempting to manage emergencies
    through the module.
-   Clinical content and any future decision-support feature require
    qualified review.

### 11.6 Auditability

Record important events without recording unnecessary sensitive content:

-   Prescription uploaded
-   OCR processing started / completed / failed
-   Extracted fields confirmed or rejected
-   Medication record created / updated / deleted
-   Reminder created / disabled
-   Admin catalogue changes

## 12. Data source strategy

Use a source adapter pattern so providers can be changed without
rewriting the UI or core business logic.

### 12.1 Proposed sources

**Indian official sources** - CDSCO and official Indian medicine
publications for regulatory / essential medicine references, subject to
source availability and permitted reuse. - National List of Essential
Medicines (NLEM) as a limited reference list, not a complete product
catalogue. - NPPA Pharma Sahi Daam as an official price-checking
resource. Do not assume an open API exists.

**Supplementary international sources** - RxNorm for normalized drug
concepts and terminology. It is US-oriented and does not represent
complete Indian brand coverage. - openFDA for US drug-label information.
It is not an Indian approval or product catalogue.

**Local curated catalogue** - Import only data with documented source,
licensing / reuse terms, region, and update process. - Mark manually
reviewed records separately from imported records. - Provide an admin
process for corrections and deactivation.

### 12.2 Source adapter interface

Implement a provider abstraction similar to:

``` ts
interface MedicineDataProvider {
  search(query: MedicineSearchQuery): Promise<MedicineSearchResult[]>;
  getById(id: string): Promise<MedicineRecord | null>;
}
```

Each provider adapter must: - Identify its source and region. - Respect
rate limits and terms. - Normalize to a shared internal model. -
Preserve original source identifiers. - Handle timeouts and unavailable
providers. - Avoid treating provider failure as "no medicine exists."

## 13. Free / low-cost technology stack

Reuse the current Medicare stack first.

  ---------------------------------------------------------------------------
  Layer             Technology            Purpose           Cost notes
  ----------------- --------------------- ----------------- -----------------
  Frontend          Next.js + React       Screens and       Open source
                                          interactions      

  Backend           NestJS + Node.js      APIs and business Open source
                                          logic             

  AI service        Python + FastAPI      OCR orchestration Open source
                                          and optional AI   

  Database          Supabase PostgreSQL   Catalogue and     Free tier has
                                          user records      quotas

  File storage      Supabase Storage      Private           Free tier has
                                          prescriptions     quotas

  OCR               Tesseract OCR         Local text        Open source
                                          extraction        

  PDF rendering     PDF.js                PDF preview       Open source

  AI explanation    Existing Gemini       Optional          Free tier limits
                    integration           plain-language    and data-use
                                          explanation       considerations

  Map               Existing              Map display       Provider terms
                    OpenStreetMap-based                     and usage limits
                    setup                                   apply

  Drug terminology  RxNorm API            Supplementary     Public access;
                                          normalization     US-focused

  Drug labels       openFDA API           Supplementary US  Free API with
                                          label data        limits

  Indian price      NPPA Pharma Sahi Daam Official price    Public resource;
  reference                               lookup            do not assume API
                                                            access

  Version control   Git / GitHub          Source management Repository plan
                                                            limits may apply
  ---------------------------------------------------------------------------

"Free stack" means the software or public resource may be used without a
software licence fee. Hosting, storage, API quotas, notification
delivery, support, compliance, and data licensing may still create
costs.

## 14. Environment configuration

Use the existing environment variable names where present. Inspect
`.env.example` before adding new variables.

Potential variables (names are proposals; align with existing
conventions):

``` env
# Existing Supabase configuration
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

# Existing internal service authentication
INTERNAL_SERVICE_TOKEN=

# Existing AI provider configuration
GEMINI_API_KEY=

# Optional external medicine data providers
RXNORM_ENABLED=false
OPENFDA_API_KEY=

# Optional OCR configuration
TESSERACT_CMD=

# Optional reminder worker configuration
REMINDER_WORKER_ENABLED=false
```

Rules: - Do not place server secrets in frontend-exposed variables. - Do
not overwrite existing environment configuration blindly. - Update
`.env.example` with placeholders only. - Document which services are
optional and how the application behaves when they are disabled.

## 15. Development phase plan

Build incrementally. Each phase must be tested and usable before moving
to the next.

### Phase 0 --- Repository inspection and planning

**Tasks** - Inspect monorepo structure and package scripts. - Identify
current Next.js routes, components, styling system, and UI library. -
Inspect NestJS modules, guards, DTO patterns, and database access. -
Inspect FastAPI routes and internal authentication. - Inspect Supabase
migrations, schemas, RLS policies, and storage buckets. - Review
`.env.example` without exposing secrets. - Identify existing
notification and scheduler infrastructure. - Write a short
implementation plan based on actual repository patterns.

**Deliverables** - Repository map - Reuse / gap analysis - Approved
route and module plan - No unnecessary architecture rewrite

**Exit criteria** - Existing architecture and conventions are
understood. - Missing external data sources are explicitly identified.

### Phase 1 --- Medicine catalogue and search (P0)

**Tasks** - Create medicine catalogue schema and migrations. - Add
source metadata and ingredient relationships. - Implement medicine
search endpoint. - Add pagination and filters. - Build Medicine
Intelligence home and search results. - Add loading, empty, and error
states. - Seed only clearly labelled demo data for development, or
import documented source data.

**Deliverables** - Working search UI - Search API - Catalogue tables -
Source-aware result cards

**Exit criteria** - Search works for exact and partial queries. -
Strength and dosage form distinctions are preserved. - No invented
production medicine facts.

### Phase 2 --- Medicine details and comparison (P0)

**Tasks** - Implement medicine detail endpoint and page. - Add
structured information sections. - Add source and last-updated
metadata. - Implement two-record comparison. - Add missing-data states
and substitution caution.

**Deliverables** - Medicine detail screen - Comparison screen - Source
transparency components

**Exit criteria** - All displayed clinical information is traceable to a
source. - Comparison never claims automatic interchangeability.

### Phase 3 --- Prescription upload and OCR (P1)

**Tasks** - Create private storage bucket and access policies. -
Implement secure upload endpoint. - Add PDF/image preview. - Integrate
Tesseract through FastAPI or an appropriate worker. - Store OCR
candidates separately from confirmed medicines. - Build review and
confirmation UI. - Handle low-confidence and unreadable fields.

**Deliverables** - Private prescription upload - OCR extraction
pipeline - User confirmation flow

**Exit criteria** - Unconfirmed OCR output cannot create a reminder. -
Unauthorized users cannot access another user's files. - OCR failures
are recoverable and visible.

### Phase 4 --- My Medicines and reminders (P1)

**Tasks** - Create user medication schema and RLS. - Build add / edit /
archive / delete flows. - Require user confirmation of instructions. -
Build reminder creation and management UI. - Integrate a scheduler or
notification mechanism only after verifying available infrastructure. -
Add timezone and delivery-state handling.

**Deliverables** - My Medicines dashboard - Reminder management -
Configured notification flow, if supported

**Exit criteria** - User data is isolated. - Reminder schedules are
user-confirmed. - Users can disable reminders.

### Phase 5 --- Price reference and pharmacy discovery (P1/P2)

**Tasks** - Add official NPPA resource link and explanatory UI. - Add
sourced price records only if a permitted data feed is available. -
Evaluate pharmacy location data and map provider terms. - Add manual
location search and map display. - Clearly label stock and opening-hours
limitations.

**Deliverables** - Price information page - Pharmacy discovery page, if
reliable location data is available

**Exit criteria** - No fabricated price, stock, or open-now claims. -
Source and data freshness are visible.

### Phase 6 --- Safety enhancements and production hardening (P2)

**Tasks** - Evaluate validated interaction data providers. - Obtain
clinical and legal review before interaction decision support. - Improve
duplicate ingredient detection. - Add admin catalogue review tools. -
Add audit logs and retention workflows. - Conduct security, privacy,
accessibility, and load testing.

**Deliverables** - Reviewed safety workflow - Admin catalogue
management - Production-readiness report

**Exit criteria** - No unsupported clinical claims. - Security and
privacy controls pass review. - Data-source limitations are documented.

## 16. Testing strategy

### 16.1 Unit tests

-   Medicine query normalization
-   Ingredient normalization
-   Strength and dosage form matching
-   Source mapping
-   Comparison logic
-   Reminder schedule validation
-   Prescription extraction parsing
-   Ownership checks

### 16.2 API integration tests

-   Search endpoint
-   Detail endpoint
-   Comparison endpoint
-   Prescription upload and processing
-   Extraction confirmation
-   Medication CRUD
-   Reminder CRUD
-   External provider timeout / error behaviour

### 16.3 Frontend tests

-   Search interactions
-   Filters
-   Medicine detail sections
-   Comparison layout
-   Upload states
-   OCR review and confirmation
-   My Medicines empty and populated states
-   Reminder creation and editing
-   Mobile responsive layout
-   Keyboard and screen-reader basics

### 16.4 Security tests

-   User A cannot read User B's medicine records.
-   User A cannot access User B's prescription.
-   Private storage is not publicly readable.
-   Service secrets are not present in browser bundles.
-   Invalid file types and oversized files are rejected.
-   Unauthenticated users cannot access private endpoints.
-   RLS and backend authorization both enforce ownership.

### 16.5 Healthcare safety tests

-   OCR uncertainty is visible.
-   Missing dosage is never inferred.
-   AI output cannot create a prescription.
-   Comparison does not recommend substitution.
-   Unsupported interaction data produces an unavailable state, not a
    safe result.
-   Every clinical information section shows source status.

## 17. Analytics and success measures

Collect privacy-conscious product metrics. Avoid storing raw health
queries or prescription contents in analytics.

Suggested metrics: - Search success rate - Search-to-detail
click-through rate - Percentage of results with source metadata -
Medicine detail completeness - Comparison usage - Prescription upload
success rate - OCR field confirmation / correction rate - Reminder
creation and disable rates - API error rate and response time -
Unauthorized access attempts

Do not optimize for the number of medicines saved or reminders marked
taken as a proxy for health outcomes.

## 18. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                    Impact                  Mitigation
  ----------------------- ----------------------- -----------------------
  Incomplete Indian       Search misses products  Use transparent source
  medicine catalogue                              coverage and curated
                                                  imports

  US dataset mismatch     Incorrect local         Label region and source
                          assumptions             clearly

  OCR misreads            Wrong medication        Require user /
  handwriting             details                 professional
                                                  confirmation

  AI fabricates clinical  Patient harm            Ground explanations in
  information                                     sourced content; no
                                                  prescribing

  Inaccurate interaction  False reassurance or    Defer until validated
  data                    alarm                   data and clinical
                                                  governance exist

  Private file exposure   Sensitive data breach   Private buckets, RLS,
                                                  backend ownership
                                                  checks

  Free-tier limits        Service interruptions   Graceful degradation
                                                  and usage monitoring

  No pharmacy inventory   Misleading availability Show location only;
  integration                                     never claim stock

  Stale price information Incorrect price         Show source date and
                          expectations            official reference link
  -----------------------------------------------------------------------

## 19. Release acceptance checklist

A release is not complete until all applicable items are checked.

### Product

-   [ ] Medicine Intelligence is accessible through existing Medicare
    navigation.
-   [ ] Search supports medicine names and ingredients.
-   [ ] Search distinguishes strength and dosage form.
-   [ ] Medicine detail pages show source metadata.
-   [ ] Comparison clearly identifies differences.
-   [ ] Clinical cautions are visible.

### Prescription and personal data

-   [ ] Prescription storage is private.
-   [ ] OCR output is marked unconfirmed.
-   [ ] User confirmation is required.
-   [ ] My Medicines is protected by ownership checks.
-   [ ] Reminders use confirmed user-entered instructions.
-   [ ] User can edit and delete personal records.

### Integrations

-   [ ] External sources are configured and documented.
-   [ ] API keys are server-only.
-   [ ] Provider errors have graceful fallback states.
-   [ ] Price and pharmacy information are not fabricated.

### Engineering

-   [ ] Database migrations are reviewed.
-   [ ] RLS policies are tested.
-   [ ] Unit and integration tests pass.
-   [ ] Responsive UI is tested.
-   [ ] `.env.example` is updated without real secrets.
-   [ ] Existing project build and health checks pass.

## 20. Instructions for an AI coding agent

When implementing this specification in the Medicare AI repository,
follow these instructions:

1.  **Inspect before editing.** Read the repository README, package
    manifests, workspace configuration, app structure, existing UI
    components, API modules, migrations, and environment templates.
2.  **Preserve the current architecture.** Use the existing Next.js,
    NestJS, FastAPI, and Supabase setup. Do not create duplicate
    services or replace working infrastructure.
3.  **Verify what exists.** Do not assume that a feature, API, table,
    provider, or environment variable exists merely because this
    document proposes it.
4.  **Create an implementation plan.** List files to add or change,
    database migrations, APIs, UI routes, and dependencies before making
    broad changes.
5.  **Implement in phases.** Complete and test Phase 1 before proceeding
    to later phases unless explicitly instructed otherwise.
6.  **Reuse the design system.** Inspect existing Medicare styles,
    tokens, typography, spacing, icons, and components. Match them.
7.  **Use real source-backed data.** Do not fabricate real medicine
    records, prices, pharmacy stock, doctor-like endorsements, clinical
    warnings, or API responses.
8.  **Keep secrets server-side.** Never expose service-role keys, Gemini
    keys, or internal service tokens to the browser.
9.  **Enforce ownership twice.** Apply backend authorization and
    database RLS to private user data.
10. **Separate OCR candidates from confirmed records.** Never silently
    convert extracted prescription text into confirmed medication
    instructions.
11. **Do not invent clinical decisions.** No diagnosis, prescription,
    dose generation, substitution approval, or unsupported interaction
    safety claims.
12. **Handle unavailable integrations honestly.** Provide a disabled or
    informational state instead of fake functionality.
13. **Add tests.** Test happy paths, empty states, failures,
    permissions, and healthcare safety rules.
14. **Run project checks.** Use the repository's actual scripts for
    linting, type checking, tests, build, and health checks.
15. **Report completion accurately.** List implemented features, files
    changed, migrations, environment variables, tests run, limitations,
    and remaining work. Do not claim a feature works if it is only a UI
    mockup.

### Required final implementation report

At the end of implementation, provide:

-   Summary of completed work
-   Features completed by phase
-   Architecture and data flow changes
-   Files created or modified
-   Database migrations and RLS policies
-   New environment variables (names only; never values)
-   External integrations and their status
-   Commands executed and test results
-   Known limitations and remaining tasks

## 21. Reference links

Use official documentation and verify current terms before
implementation:

-   Medicare repository: https://github.com/rushabhbramhade/Medicare-2.0
-   Supabase documentation: https://supabase.com/docs
-   Next.js documentation: https://nextjs.org/docs
-   NestJS documentation: https://docs.nestjs.com
-   FastAPI documentation: https://fastapi.tiangolo.com
-   Tesseract OCR: https://github.com/tesseract-ocr/tesseract
-   PDF.js: https://mozilla.github.io/pdf.js/
-   RxNorm: https://www.nlm.nih.gov/research/umls/rxnorm/
-   openFDA: https://open.fda.gov/apis/drug/
-   CDSCO: https://cdsco.gov.in/
-   NPPA Pharma Sahi Daam: https://www.nppa.gov.in/en/pharma_sahi_daam

------------------------------------------------------------------------

**End of specification.**
