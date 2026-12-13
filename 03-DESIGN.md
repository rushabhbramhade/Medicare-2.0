# Medicare AI — Doctor Intelligence UX/UI Design (Real-Data Edition)

## 1. Design principles

Preserve the existing Medicare AI app shell, sidebar, top bar, typography, spacing, teal/navy palette and responsive patterns. Design for real data and visible provenance. Never use sample profiles, fake star ratings or fake available slots to make empty states look populated.

## 2. Navigation

Reuse or add role-aware destinations:
- Discover Doctors — patient/public.
- My Appointments — patient.
- Provider Portal — approved doctor/provider only.
- Verification Queue — admin/verifier only.

Do not expose privileged navigation to ordinary patients.

## 3. Discover Doctors screen

### Search controls
- Doctor name or specialty search.
- City/locality; use device location only after explicit permission.
- Radius only where geospatial data supports it.
- Consultation type only if provider supports it.
- Date selector for availability search.
- Optional language/system-of-medicine filters only when supplied by providers.

A source-status row must explain which sources responded:
- Medicare participating providers.
- Live UHI provider response (only when actually configured and queried).
- HPR registry lookup (only when authorized).
- Manual NMR verification is profile evidence, not a live directory source.

Coverage note: “Results include participating providers and connected data sources. This is not a complete list of all doctors.”

### Doctor result card
Show only available fields:
- Professional name and specialty.
- Qualifications with source if present.
- Clinic and city.
- Verification status with scope/date.
- Next slot only when the current provider availability endpoint returns one.
- Consultation type and fee only when current/provider supplied.
- View Profile and Book actions.

No placeholder 4.8 ratings. Ratings only after a genuine, moderated review system or trusted provider rating exists.

### Empty/error/partial states
- Empty: “No participating doctors matched this search.” Offer filters/location change and official NMR search link for professional registration checking.
- Partial: show results from successful sources and identify unavailable sources.
- Offline/provider error: do not display “No doctors exist”; distinguish service unavailable from genuine no-match.

## 4. Doctor profile screen

Sections:
1. Professional identity and specialty.
2. Qualifications and source metadata.
3. Registration check card: `Verified via HPR`, `Checked against NMC NMR`, `Pending`, `Unable to verify`, `Not checked`, `Stale`.
4. Explanation of verification scope: a registration check does not verify all clinic/profile fields.
5. Clinic locations and public contacts.
6. Consultation options and fee when supplied.
7. Upcoming availability from provider source.
8. Data source and last updated dates.

Never expose uploaded credential documents, private registration data, reviewer notes or private doctor email/phone.

## 5. Availability and booking screen

- Calendar/date picker with explicit clinic timezone.
- Slots show availability source and fetched/update time.
- Refresh action.
- Selecting a slot triggers authoritative server-side revalidation.
- Pending state: “Appointment request sent — waiting for clinic confirmation.”
- Confirmed state only after a persisted doctor/provider confirmation.
- Conflict state: “This slot was just taken. Refresh and choose another.”
- Do not use a green success state when an external network response is still pending.

## 6. My Appointments

Tabs: Requested/Pending, Confirmed, Declined, Cancelled, Completed. Each item shows clinic/doctor, date/time/timezone, status, updated time and allowed actions. Realtime update if available; otherwise polling with “Last refreshed” timestamp.

## 7. Provider Portal

Role-protected sections:
- Profile details and profile publication state.
- Registration/verification status.
- Clinics and locations.
- Weekly schedule editor.
- Date exceptions/holidays/closures.
- Upcoming appointment requests.
- Accept/decline actions.

Do not allow a doctor to mark credentials verified. Require explicit save/publish action for schedules and show last-updated time.

## 8. Admin Verification Queue

- Pending provider applications.
- Registration body, identifier (restricted), state council and supporting evidence.
- Official NMR/HPR lookup link.
- Outcome, source, date, reviewer and private notes.
- Approve/reject/request-more-information actions.
- Auditable history.

A manual registry check must be labelled manual, never “API verified”.

## 9. Status language

Use text, icon and accessible labels—not colour alone:
- Verified via HPR.
- Checked against NMC NMR on [date].
- Provider submitted — not verified.
- Pending review.
- Unable to verify.
- Stale verification.
- Live provider availability.
- Updated by clinic.
- Availability unavailable.

## 10. Clinic map

Reuse the current Medicare map implementation. Show a marker only when the clinic has valid coordinates from provider-supplied or verified facility data. Marker detail must match the selected doctor/clinic. Do not imply open status, emergency capacity or available slots from the map pin. If the map service is unavailable, keep the doctor list and address usable.

## 11. Responsive and accessibility behavior

Desktop: search and results, map optional only if existing location module supports it. Tablet: stacked search/results. Mobile: full-width cards, compact calendar, touch-friendly actions, booking confirmation sheet. All controls need semantic labels, keyboard access, visible focus and screen-reader announcements for booking state changes. Date/time must show timezone.
