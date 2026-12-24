import * as FileSystem from 'expo-file-system';
import { createApi } from './api';
import { tokenPair } from '../test/fake-api';

describe('the API client', () => {
  it('sends the app version on every call and the bearer where it has one', async () => {
    const fetchImpl = jest.fn(() =>
      Promise.resolve(Response.json(tokenPair(1))),
    ) as unknown as typeof fetch;
    const api = createApi(fetchImpl);
    const answer = await api.refresh(
      tokenPair(1).refreshToken,
      '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f',
    );
    expect(answer).toEqual({ ok: true, data: tokenPair(1) });
    const [url, init] = (fetchImpl as unknown as jest.Mock).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://bos.test/api/v1/auth/mobile/refresh');
    expect(init.headers).toMatchObject({
      'x-app-version': '1.0.0',
      'content-type': 'application/json',
    });
    await api.me(tokenPair(1).accessToken);
    const [, meInit] = (fetchImpl as unknown as jest.Mock).mock.calls[1] as [string, RequestInit];
    expect(meInit.headers).toMatchObject({ authorization: `Bearer ${tokenPair(1).accessToken}` });
  });

  it('answers the server’s reason, the code without one, and offline when nothing answered', async () => {
    const refusal = (body: unknown, status: number) =>
      createApi(() => Promise.resolve(Response.json(body, { status })));
    expect(
      await refusal(
        {
          error: {
            code: 'unauthorized',
            message: 'x',
            details: { reason: 'device_revoked' },
            requestId: 'r',
          },
        },
        401,
      ).me('t'),
    ).toEqual({ ok: false, reason: 'device_revoked', status: 401 });
    expect(
      await refusal({ error: { code: 'rate_limited', message: 'x', requestId: 'r' } }, 429).me('t'),
    ).toEqual({
      ok: false,
      reason: 'rate_limited',
      status: 429,
    });
    const down = createApi(() => Promise.reject(new TypeError('Network request failed')));
    expect(await down.me('t')).toEqual({ ok: false, reason: 'offline' });
  });

  it('asks whether the phone is to empty itself, and takes nothing but a whole answer for it', async () => {
    let answer: unknown = { ended: true, empty: true };
    const fetchImpl = jest.fn(() => Promise.resolve(Response.json(answer)));
    const api = createApi(fetchImpl as unknown as typeof fetch);
    const from = tokenPair(1).refreshToken;
    const phone = '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f';
    expect(await api.check(from, phone)).toEqual({ ok: true, data: { ended: true, empty: true } });
    await api.check(from, phone, { changes: 3, photos: 1 });
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toBe('https://bos.test/api/v1/auth/mobile/check');
    const body = (n: number) => JSON.parse(calls[n]?.[1].body as string) as unknown;
    const asked = { refreshToken: from, deviceId: phone, appVersion: '1.0.0' };
    expect(body(0)).toEqual(asked);
    expect(body(1)).toEqual({ ...asked, emptied: { changes: 3, photos: 1 } });
    for (const doubtful of [{ empty: true }, { ended: true, empty: 'yes' }, 'empty', null]) {
      answer = doubtful;
      expect(await api.check(from, phone)).toMatchObject({ ok: false });
    }
  });

  it('sends the phone’s alert token with the bearer, and null to forget it (F5)', async () => {
    const fetchImpl = jest.fn(() => Promise.resolve(Response.json({ registered: true })));
    const api = createApi(fetchImpl as unknown as typeof fetch);
    expect(await api.setPushToken('t', 'fcm-token-of-this-phone')).toEqual({
      ok: true,
      data: { registered: true },
    });
    await api.setPushToken('t', null);
    const calls = fetchImpl.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toBe('https://bos.test/api/v1/auth/mobile/push-token');
    expect(calls[0]?.[1]).toMatchObject({ method: 'POST' });
    expect(calls[0]?.[1].headers).toMatchObject({ authorization: 'Bearer t' });
    const body = (n: number) => JSON.parse(calls[n]?.[1].body as string) as unknown;
    expect(body(0)).toEqual({ pushToken: 'fcm-token-of-this-phone' });
    expect(body(1)).toEqual({ pushToken: null });
  });

  describe('a photo’s upload (F4, sent from the file in F5)', () => {
    const signed = {
      fileId: '01990000-0000-7000-8000-00000000000a',
      uploadUrl: 'https://store.test/a',
      headers: { 'x-amz-checksum-sha256': 'c' },
      expiresAt: '2026-12-04T10:15:00.000Z',
    };
    const fs = FileSystem as unknown as {
      __files: Map<string, { size: number; sha256: string }>;
      __uploads: { url: string; options: Record<string, unknown> }[];
      __upload: { answer: number; fail: boolean };
    };
    beforeEach(() => {
      fs.__files.clear();
      fs.__uploads.length = 0;
      fs.__upload.answer = 200;
      fs.__upload.fail = false;
    });

    it('reads the photo first: one the phone no longer has is missing, never offline', async () => {
      const api = createApi(() => Promise.reject(new TypeError('Network request failed')));
      expect(await api.sendPhoto(signed, { uri: 'file:///cache/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'photo_missing',
      });
      fs.__files.set('file:///cache/a.jpg', { size: 2, sha256: 'c' });
      expect(await api.sendPhoto(signed, { uri: 'file:///cache/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'photo_missing',
      });
      expect(fs.__uploads).toHaveLength(0);
    });

    it('sends the file itself to the signed address with only the signed headers', async () => {
      fs.__files.set('file:///docs/a.jpg', { size: 3, sha256: 'c' });
      const api = createApi(() => Promise.reject(new Error('the store is not reached by fetch')));
      const progress: [number, number][] = [];
      expect(
        await api.sendPhoto(signed, { uri: 'file:///docs/a.jpg', size: 3 }, (sent, total) =>
          progress.push([sent, total]),
        ),
      ).toEqual({ ok: true, data: null });
      expect(fs.__uploads).toHaveLength(1);
      const [put] = fs.__uploads;
      expect(put?.url).toBe(signed.uploadUrl);
      expect(put?.options).toMatchObject({
        httpMethod: 'PUT',
        uploadType: FileSystem.UploadType.BINARY_CONTENT,
        headers: signed.headers,
      });
      expect(Object.keys(put?.options.headers as object)).toEqual(['x-amz-checksum-sha256']);
      expect(progress).toEqual([[3, 3]]);
    });

    it('answers the store’s refusal with its status, and offline when the store cannot be reached', async () => {
      fs.__files.set('file:///docs/a.jpg', { size: 3, sha256: 'c' });
      const api = createApi(() => Promise.reject(new TypeError('Network request failed')));
      fs.__upload.answer = 403;
      expect(await api.sendPhoto(signed, { uri: 'file:///docs/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'unexpected',
        status: 403,
      });
      fs.__upload.fail = true;
      expect(await api.sendPhoto(signed, { uri: 'file:///docs/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'offline',
      });
    });

    it('marks the upload complete with the photo’s own key, the same on every try', async () => {
      const fetchImpl = jest.fn(() =>
        Promise.resolve(Response.json({ fileId: signed.fileId, status: 'scanning' })),
      );
      const api = createApi(fetchImpl as unknown as typeof fetch);
      const key = '01990000-0000-7000-8000-0000000000aa';
      for (let i = 0; i < 2; i += 1) {
        expect(await api.completePhoto('t', signed.fileId, 'attendance_selfie', key)).toEqual({
          ok: true,
          data: { fileId: signed.fileId, status: 'scanning' },
        });
      }
      for (const call of fetchImpl.mock.calls as unknown as [string, RequestInit][]) {
        expect(call[0]).toBe(`https://bos.test/api/v1/files/${signed.fileId}/complete`);
        expect(call[1].headers).toMatchObject({ 'idempotency-key': key });
      }
    });
  });

  it('sends the code again with the refresh token, and answers a due code’s reason (SR1-M1)', async () => {
    const fetchImpl = jest.fn(() => Promise.resolve(Response.json(tokenPair(3))));
    const api = createApi(fetchImpl as unknown as typeof fetch);
    expect(
      await api.secondFactor(
        tokenPair(1).refreshToken,
        '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f',
        '492039',
      ),
    ).toEqual({ ok: true, data: tokenPair(3) });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://bos.test/api/v1/auth/mobile/second-factor');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ 'content-type': 'application/json' });
    expect(init.headers).not.toHaveProperty('authorization');
    expect(JSON.parse(init.body as string)).toEqual({
      refreshToken: tokenPair(1).refreshToken,
      deviceId: '6f1c2a4e-8b3d-4c5a-9e7f-0a1b2c3d4e5f',
      appVersion: '1.0.0',
      totpCode: '492039',
    });

    const due = createApi(() =>
      Promise.resolve(
        Response.json(
          {
            error: {
              code: 'unauthorized',
              message: 'x',
              details: { reason: 'second_factor_due' },
              requestId: 'r',
            },
          },
          { status: 401 },
        ),
      ),
    );
    expect(await due.refresh(tokenPair(1).refreshToken, 'd')).toEqual({
      ok: false,
      reason: 'second_factor_due',
      status: 401,
    });
  });
});
