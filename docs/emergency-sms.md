# Emergency SMS with Twilio

Medicare AI sends the emergency helper alert with Twilio Programmable SMS. Firebase and browser Web Push are no longer used for emergency notifications.

## Flow

1. The patient saves a helper and confirms consent on `/emergency`. Patient name, patient phone and helper phone come from the saved profile.
2. The patient presses **Activate SOS** and confirms. No emergency details are requested from the patient.
3. The browser requests the current position with a bounded timeout. It retries once, then uses a last-known location if it is less than five minutes old. If neither is available, the event is marked `UNAVAILABLE` and the workflow continues.
4. The API creates the event and a time-limited helper link immediately. The link is generated before any SMS is sent.
5. The API enriches the event before sending SMS:
   - Reverse-geocodes the captured coordinates with Google Geocoding.
   - Looks up nearby hospitals with Google Places (New), bounded to five seconds.
   - Selects the nearest hospital and stores its name, verified address, phone and Google Maps link.
   - Matches a verified ambulance contact when one is available.
6. Only after enrichment finishes (or times out) does the outbox enqueue exactly one SMS job.
7. One SMS is sent to the saved helper phone through Twilio. The message follows the fixed structure below and contains the real secure link.
8. Twilio status callbacks update the event from queued to sent, delivered, undelivered, or failed.
9. If the SMS fails, the patient can press **Retry SMS** once per manual action. There are no automatic SMS retries.
10. The UI always keeps Call 112 and Call helper available.

## SMS structure

```text
MEDICARE AI — Emergency SOS

Emergency

MEDICARE AI SOS: {patientName} needs urgent help.

Patient: {patientName}

Call: {patientPhone}

Emergency location & hospital details:

{secureEmergencyLink}

Ambulance: 108

Please contact the patient immediately.
```

The patient name is shortened and stripped to safe characters. The phone is normalized to E.164. The link is the real HMAC-derived helper URL.

## Configuration

```env
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=+1...
TWILIO_ENABLED=false
TWILIO_TEST_MODE=true
TWILIO_DRY_RUN=true
TWILIO_MAX_TEST_SMS_PER_DAY=3
TWILIO_MAX_SMS_PER_SOS=1
TWILIO_TEST_ALLOWED_RECIPIENTS=
TWILIO_MAX_SEGMENTS_PER_MESSAGE=3
TWILIO_MAX_SMS_PER_DAY=50
TWILIO_STATUS_CALLBACK_URL=https://your-api.example.com/api/v1/webhooks/twilio/message-status
EMERGENCY_LINK_BASE_URL=https://your-web.example.com
EMERGENCY_TOKEN_SECRET=
```

- `TWILIO_ENABLED=false` is the development default. Twilio is not called and the event reports `NOT_CONFIGURED`.
- `TWILIO_DRY_RUN=true` is the second safety gate. When Twilio is enabled but dry-run is on, the event reports `DRY_RUN` and no request is made.
- `TWILIO_TEST_MODE=true` requires the helper number to be in `TWILIO_TEST_ALLOWED_RECIPIENTS` and verified in Twilio before a real send.
- The daily cap is enforced with an atomic JSON-store reservation before the Twilio request.
- `TWILIO_MAX_SMS_PER_SOS=1` and the event reservation prevent a duplicate send for the same SOS.
- `TWILIO_MAX_SEGMENTS_PER_MESSAGE=3` keeps the message short enough for Indian carriers. A six-segment body was filtered with Twilio error 30044; the current four-line body is two segments. The body is checked before sending.
- `EMERGENCY_TOKEN_SECRET` is optional. If blank, the API generates a secret and stores it in `DATA_DIR`. Set a stable value in production so tokens survive redeploys.
- `TWILIO_STATUS_CALLBACK_URL` must be the public URL of the API webhook. Twilio signature validation uses this exact URL.

## Enabling real SMS

1. Set `TWILIO_ENABLED=true`.
2. Set `TWILIO_DRY_RUN=false`.
3. Keep `TWILIO_TEST_MODE=true` and add your own verified number to `TWILIO_TEST_ALLOWED_RECIPIENTS`.
4. Activate one SOS and confirm the message and the helper link.
5. For production, set `TWILIO_TEST_MODE=false`, set a production daily cap, and configure the status callback URL.

Twilio trial accounts can send only to verified destination numbers. A Twilio error is reported honestly and is not retried automatically.

## Safety and privacy

- Only one SMS is sent per SOS event. SOS Again creates a new event and a new link.
- No automatic retry after a failed send. The UI offers a manual Retry SMS action.
- Raw phone numbers are not written to logs. The UI shows a masked number.
- The helper link is HMAC-derived. Only the hash is stored in the event record.
- The helper link is time-limited and shows limited event fields.
- Provider acceptance is not delivery. The UI never claims that the helper received or read the message.
- Medicare AI is a communication aid, not a dispatch service.

## Automated tests

```bash
npm run test:sms
```

The test uses a mocked Twilio client. It never sends a real SMS. It covers the message body, dry-run, test allowlist, daily cap and duplicate-SOS protection.
