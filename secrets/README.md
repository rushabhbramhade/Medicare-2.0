# Local secret files

This directory is for local secret files only. It is ignored by git except for this README.

Emergency SMS uses Twilio credentials from `apps/api/.env`:

```env
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=+1...
```

Never expose the Twilio auth token to the browser. The API reads it server-side only.

If you use a file-based secret manager, keep the file here and reference its path from the API environment. Do not commit it.
