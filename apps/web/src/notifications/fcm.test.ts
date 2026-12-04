import { memoryLogger } from '@shakti/domain';
import { decodeJwt, decodeProtectedHeader, exportPKCS8, generateKeyPair } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  FCM_SCOPE,
  FCM_TOKEN_URL,
  fcmConfig,
  fcmSendUrl,
  fcmSender,
  phoneSender,
  resetFcmAccessTokens,
  type FcmConfig,
  type PhoneMessage,
} from './fcm';

// The FCM adapter (docs/runs/phase4/f5-uploads-push.md point 6) against a stand-in `fetch`: the
// service account's assertion and its claims, only Google's two fixed addresses, the access token
// kept until shortly before it ends, the answers that make a token gone, and no token in a log line.
// The key pair is made at test time; nothing leaves the machine.

const PROJECT = 'shakti-field-test';
const EMAIL = 'fcm-sender@shakti-field-test.iam.gserviceaccount.com';
const PHONE_TOKEN = 'fcm-registration-token-of-the-test-phone';
const ACCESS = 'access-value-from-the-stand-in';
const MESSAGE: PhoneMessage = {
  title: 'Visit booked',
  body: 'A visit was booked for you, or moved to a new time. Tap to open the project.',
  data: {
    noticeId: '01990000-0000-7000-8000-000000000001',
    type: 'visit_assigned',
    projectId: '01990000-0000-7000-8000-000000000002',
    userId: '01990000-0000-7000-8000-000000000003',
  },
};

let config: FcmConfig;

beforeAll(async () => {
  const { privateKey } = await generateKeyPair('RS256', { extractable: true });
  config = { projectId: PROJECT, clientEmail: EMAIL, privateKey: await exportPKCS8(privateKey) };
});

// The access token is kept for the process; every case starts with none.
beforeEach(() => {
  resetFcmAccessTokens();
});

interface Call {
  url: string;
  init: RequestInit;
}

/** A stand-in `fetch` answering the token service and the send address as told, recording calls. */
function standIn(send: () => Response, token: () => Response = granted) {
  const calls: Call[] = [];
  const fetch = (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url, init: init ?? {} });
    return Promise.resolve(url === FCM_TOKEN_URL ? token() : send());
  };
  return { calls, fetch };
}

function granted(): Response {
  return Response.json({ access_token: ACCESS, expires_in: 3600, token_type: 'Bearer' });
}

const fcmError = (status: number, body: unknown) => Response.json(body, { status });

describe('fcmSender', () => {
  it("signs the service account's assertion and sends the message to the project's address", async () => {
    const stand = standIn(() => Response.json({ name: 'projects/x/messages/1' }));
    const now = Date.UTC(2026, 11, 4, 9, 0, 0);
    const sender = fcmSender(config, { fetch: stand.fetch, now: () => now });
    expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe('ok');

    expect(stand.calls.map((c) => c.url)).toEqual([FCM_TOKEN_URL, fcmSendUrl(PROJECT)]);
    expect(fcmSendUrl(PROJECT)).toBe(
      'https://fcm.googleapis.com/v1/projects/shakti-field-test/messages:send',
    );
    for (const call of stand.calls) {
      expect(call.init.method).toBe('POST');
      expect(call.init.redirect).toBe('error');
      expect(call.init.signal).toBeInstanceOf(AbortSignal);
    }

    const form = new URLSearchParams(stand.calls[0]?.init.body as string);
    expect(form.get('grant_type')).toBe('urn:ietf:params:oauth:grant-type:jwt-bearer');
    const assertion = form.get('assertion') ?? '';
    expect(decodeProtectedHeader(assertion)).toEqual({ alg: 'RS256', typ: 'JWT' });
    expect(decodeJwt(assertion)).toEqual({
      iss: EMAIL,
      aud: FCM_TOKEN_URL,
      scope: FCM_SCOPE,
      iat: now / 1000,
      exp: now / 1000 + 3600,
    });

    const send = stand.calls[1];
    expect(new Headers(send?.init.headers).get('authorization')).toBe(`Bearer ${ACCESS}`);
    expect(JSON.parse(send?.init.body as string)).toEqual({
      message: {
        token: PHONE_TOKEN,
        notification: { title: MESSAGE.title, body: MESSAGE.body },
        android: { priority: 'high', notification: { channel_id: 'work' } },
        data: MESSAGE.data,
      },
    });
  });

  it('keeps the access token until five minutes before it ends, and asks again after a 401', async () => {
    let now = 0;
    let answer = () => Response.json({});
    const stand = standIn(() => answer());
    const sender = fcmSender(config, { fetch: stand.fetch, now: () => now });
    await sender.send(PHONE_TOKEN, MESSAGE);
    now = 54 * 60 * 1000;
    await sender.send(PHONE_TOKEN, MESSAGE);
    expect(stand.calls.filter((c) => c.url === FCM_TOKEN_URL)).toHaveLength(1);
    now = 56 * 60 * 1000;
    await sender.send(PHONE_TOKEN, MESSAGE);
    expect(stand.calls.filter((c) => c.url === FCM_TOKEN_URL)).toHaveLength(2);
    answer = () => fcmError(401, { error: { status: 'UNAUTHENTICATED' } });
    expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe('failed');
    answer = () => Response.json({});
    expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe('ok');
    expect(stand.calls.filter((c) => c.url === FCM_TOKEN_URL)).toHaveLength(3);
  });

  it('shares one token call among concurrent sends, and keeps the token for the next batch', async () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const calls: string[] = [];
    const fetch = async (input: string | URL | Request) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      if (url === FCM_TOKEN_URL) {
        await held;
        return granted();
      }
      return Response.json({});
    };
    const now = () => 0;
    const batch = fcmSender(config, { fetch, now });
    const sends = Array.from({ length: 8 }, () => batch.send(PHONE_TOKEN, MESSAGE));
    release();
    expect(await Promise.all(sends)).toEqual(Array.from({ length: 8 }, () => 'ok'));
    expect(calls.filter((url) => url === FCM_TOKEN_URL)).toHaveLength(1);

    // The next batch makes its own sender (deliverNoticeBatch does), and reuses the kept token.
    const next = fcmSender(config, { fetch, now });
    expect(await next.send(PHONE_TOKEN, MESSAGE)).toBe('ok');
    expect(calls.filter((url) => url === FCM_TOKEN_URL)).toHaveLength(1);
    expect(calls.filter((url) => url === fcmSendUrl(PROJECT))).toHaveLength(9);
  });

  it('lets the next send ask again after the shared token call failed', async () => {
    let tokenAnswer = () => fcmError(500, {});
    const stand = standIn(
      () => Response.json({}),
      () => tokenAnswer(),
    );
    const sender = fcmSender(config, { fetch: stand.fetch, now: () => 0 });
    expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe('failed');
    tokenAnswer = granted;
    expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe('ok');
    expect(stand.calls.filter((c) => c.url === FCM_TOKEN_URL)).toHaveLength(2);
  });

  it('answers gone for an unregistered token or one that is not a token, failed otherwise', async () => {
    const cases: [Response, 'gone' | 'failed'][] = [
      [fcmError(404, { error: { status: 'NOT_FOUND' } }), 'gone'],
      [
        fcmError(400, {
          error: {
            status: 'INVALID_ARGUMENT',
            details: [{ errorCode: 'UNREGISTERED' }],
          },
        }),
        'gone',
      ],
      [
        fcmError(400, {
          error: {
            status: 'INVALID_ARGUMENT',
            details: [{ fieldViolations: [{ field: 'message.token' }] }],
          },
        }),
        'gone',
      ],
      [
        fcmError(400, {
          error: {
            status: 'INVALID_ARGUMENT',
            details: [{ fieldViolations: [{ field: 'message.android.ttl' }] }],
          },
        }),
        'failed',
      ],
      [fcmError(429, { error: { status: 'RESOURCE_EXHAUSTED' } }), 'failed'],
      [fcmError(503, { error: { status: 'UNAVAILABLE' } }), 'failed'],
      [new Response('not json', { status: 500 }), 'failed'],
    ];
    for (const [response, outcome] of cases) {
      const sender = fcmSender(config, { fetch: standIn(() => response).fetch });
      expect(await sender.send(PHONE_TOKEN, MESSAGE)).toBe(outcome);
    }
  });

  it('fails a push, never the batch, when the token service refuses or the network breaks', async () => {
    const refused = standIn(
      () => Response.json({}),
      () => fcmError(400, { error: 'invalid_grant' }),
    );
    expect(await fcmSender(config, { fetch: refused.fetch }).send(PHONE_TOKEN, MESSAGE)).toBe(
      'failed',
    );
    expect(refused.calls.map((c) => c.url)).toEqual([FCM_TOKEN_URL]);
    const broken = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    expect(await fcmSender(config, { fetch: broken }).send(PHONE_TOKEN, MESSAGE)).toBe('failed');
  });

  it('logs the status of a failure only, never the token, the key or the access token', async () => {
    const logger = memoryLogger();
    for (const [send, token] of [
      [() => fcmError(503, { error: { status: 'UNAVAILABLE' } }), granted],
      [() => Response.json({}), () => fcmError(400, { error: 'invalid_grant' })],
    ] as const) {
      resetFcmAccessTokens(); // the second sender would otherwise reuse the first one's token
      await fcmSender(config, { fetch: standIn(send, token).fetch, logger }).send(
        PHONE_TOKEN,
        MESSAGE,
      );
    }
    expect(logger.entries.map((e) => e.event)).toEqual([
      'notifications.fcm_send_failed',
      'notifications.fcm_auth_failed',
    ]);
    const written = JSON.stringify(logger.entries);
    for (const secret of [PHONE_TOKEN, ACCESS, EMAIL, config.privateKey]) {
      expect(written).not.toContain(secret);
    }
  });
});

describe('phoneSender', () => {
  it('is off without all three variables, and on with them', () => {
    const env = {
      FCM_PROJECT_ID: PROJECT,
      FCM_CLIENT_EMAIL: EMAIL,
      FCM_PRIVATE_KEY: config.privateKey.replace(/\n/g, '\\n'),
    };
    expect(phoneSender({})).toBeUndefined();
    expect(phoneSender({ ...env, FCM_PRIVATE_KEY: '' })).toBeUndefined();
    expect(phoneSender({ ...env, FCM_PROJECT_ID: 'Not A Project' })).toBeUndefined();
    expect(phoneSender(env)).toBeDefined();
    // A key pasted into one line reads as the key itself.
    expect(fcmConfig(env)?.privateKey).toBe(config.privateKey.trim());
  });
});
