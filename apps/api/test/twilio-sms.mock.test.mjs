import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TwilioSmsProvider,
  buildEmergencySmsBody,
  estimateSegments,
} from '../dist/emergency/twilio-sms.provider.js';

const TODAY = new Date().toISOString().slice(0, 10);
const VERIFIED = '+919699332415';
const LINK = 'https://example.test/e/secure-token';

class FakeConfig {
  constructor(values) {
    this.values = values;
  }
  get(key) {
    return this.values[key];
  }
}

class FakeStore {
  constructor(budget = null) {
    this.budget = budget;
  }
  async read(_key, fallback) {
    return this.budget ?? fallback;
  }
  async update(_key, fallback, fn) {
    this.budget = fn(this.budget ?? fallback);
    return this.budget;
  }
}

function config(overrides = {}) {
  return new FakeConfig({
    TWILIO_ACCOUNT_SID: 'ACtest',
    TWILIO_AUTH_TOKEN: 'test-token',
    TWILIO_PHONE_NUMBER: '+15550000000',
    TWILIO_ENABLED: 'true',
    TWILIO_TEST_MODE: 'true',
    TWILIO_DRY_RUN: 'false',
    TWILIO_TEST_ALLOWED_RECIPIENTS: VERIFIED,
    TWILIO_MAX_TEST_SMS_PER_DAY: '3',
    TWILIO_MAX_SMS_PER_SOS: '1',
    TWILIO_MAX_SEGMENTS_PER_MESSAGE: '6',
    ...overrides,
  });
}

function event(id = 'evt-test', helperPhone = VERIFIED) {
  return {
    id,
    patientName: 'Demo Patient',
    patientPhone: '+919000011111',
    helperPhone,
    locationStatus: 'CAPTURED',
  };
}

function fakeClient() {
  const calls = [];
  return {
    calls,
    messages: {
      create: async (payload) => {
        calls.push(payload);
        return { sid: 'SM_MOCK_123', status: 'queued', numSegments: '5' };
      },
    },
    outgoingCallerIds: {
      list: async () => [{ phoneNumber: VERIFIED }],
    },
  };
}

test('SMS body follows the required structure and contains the secure link', () => {
  const body = buildEmergencySmsBody(event(), LINK);
  assert.match(body, /^MEDICARE AI SOS: Demo Patient needs urgent help\./);
  assert.match(body, /Call: \+919000011111/);
  assert.match(body, /Location & hospital: /);
  assert.ok(body.includes(LINK));
  assert.match(body, /Ambulance: 108/);
  assert.ok(estimateSegments(body) <= 3);
});

test('dry-run never calls Twilio', async () => {
  const store = new FakeStore();
  const provider = new TwilioSmsProvider(config({ TWILIO_DRY_RUN: 'true' }), store);
  const client = fakeClient();
  provider.client = client;
  const result = await provider.sendEmergencySms(event(), LINK);
  assert.equal(result.status, 'DRY_RUN');
  assert.equal(client.calls.length, 0);
  assert.equal(store.budget, null);
});

test('test-mode allowlist blocks an unlisted helper number', async () => {
  const store = new FakeStore();
  const provider = new TwilioSmsProvider(config(), store);
  provider.client = fakeClient();
  const result = await provider.sendEmergencySms(event('evt-unlisted', '+919000011111'), LINK);
  assert.equal(result.status, 'BLOCKED_BY_TEST_LIMIT');
  assert.equal(result.errorCode, 'TEST_ALLOWLIST');
});

test('mocked Twilio acceptance stores the SID and sends exactly once per SOS', async () => {
  const store = new FakeStore();
  const provider = new TwilioSmsProvider(config(), store);
  const client = fakeClient();
  provider.client = client;

  const first = await provider.sendEmergencySms(event('evt-once'), LINK);
  assert.equal(first.accepted, true);
  assert.equal(first.status, 'PROVIDER_ACCEPTED');
  assert.equal(first.providerMessageId, 'SM_MOCK_123');
  assert.equal(client.calls.length, 1);
  assert.ok(client.calls[0].body.includes(LINK));

  const second = await provider.sendEmergencySms(event('evt-once'), LINK);
  assert.equal(second.status, 'BLOCKED_BY_TEST_LIMIT');
  assert.equal(second.errorCode, 'DUPLICATE_EVENT');
  assert.equal(client.calls.length, 1);
});

test('daily test cap blocks the fourth real send attempt', async () => {
  const store = new FakeStore({ date: TODAY, count: 3, eventIds: [], entries: [] });
  const provider = new TwilioSmsProvider(config(), store);
  const client = fakeClient();
  provider.client = client;
  const result = await provider.sendEmergencySms(event('evt-cap'), LINK);
  assert.equal(result.status, 'BLOCKED_BY_TEST_LIMIT');
  assert.equal(result.errorCode, 'DAILY_CAP');
  assert.equal(client.calls.length, 0);
});

test('a failed Twilio send releases the daily reservation for a manual retry', async () => {
  const store = new FakeStore();
  const provider = new TwilioSmsProvider(config(), store);
  provider.client = {
    messages: {
      create: async () => {
        throw new Error('network unavailable');
      },
    },
    outgoingCallerIds: { list: async () => [{ phoneNumber: VERIFIED }] },
  };

  const failed = await provider.sendEmergencySms(event('evt-retry'), LINK);
  assert.equal(failed.accepted, false);
  assert.equal(store.budget.count, 0);
  assert.deepEqual(store.budget.eventIds, []);

  provider.client = fakeClient();
  const retried = await provider.sendEmergencySms(event('evt-retry'), LINK);
  assert.equal(retried.accepted, true);
  assert.equal(retried.status, 'PROVIDER_ACCEPTED');
  assert.equal(store.budget.count, 1);
});
