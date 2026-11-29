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

  describe('a photo’s upload (F4)', () => {
    const signed = {
      fileId: '01990000-0000-7000-8000-00000000000a',
      uploadUrl: 'https://store.test/a',
      headers: { 'x-amz-checksum-sha256': 'c' },
    };

    it('reads the photo first: one the phone no longer has is missing, never offline', async () => {
      const gone = createApi(() => Promise.reject(new TypeError('Network request failed')));
      expect(await gone.sendPhoto(signed, { uri: 'file:///cache/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'photo_missing',
      });
      const shorter = createApi(() => Promise.resolve(new Response(new Blob(['ab']))));
      expect(await shorter.sendPhoto(signed, { uri: 'file:///cache/a.jpg', size: 3 })).toEqual({
        ok: false,
        reason: 'photo_missing',
      });
    });

    it('sends the bytes to the signed address, and offline when the store cannot be reached', async () => {
      const fetchImpl = jest.fn((url: string) =>
        url.startsWith('file:')
          ? Promise.resolve(new Response(new Blob(['abc'])))
          : Promise.resolve(new Response(null, { status: 200 })),
      );
      const api = createApi(fetchImpl as unknown as typeof fetch);
      expect(await api.sendPhoto(signed, { uri: 'file:///docs/a.jpg', size: 3 })).toEqual({
        ok: true,
        data: null,
      });
      const [url, init] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
      expect(url).toBe(signed.uploadUrl);
      expect(init).toMatchObject({ method: 'PUT', headers: signed.headers });
      const cut = createApi(((url: string) =>
        url.startsWith('file:')
          ? Promise.resolve(new Response(new Blob(['abc'])))
          : Promise.reject(new TypeError('Network request failed'))) as unknown as typeof fetch);
      expect(await cut.sendPhoto(signed, { uri: 'file:///docs/a.jpg', size: 3 })).toEqual({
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
          data: { fileId: signed.fileId },
        });
      }
      for (const call of fetchImpl.mock.calls as unknown as [string, RequestInit][]) {
        expect(call[0]).toBe(`https://bos.test/api/v1/files/${signed.fileId}/complete`);
        expect(call[1].headers).toMatchObject({ 'idempotency-key': key });
      }
    });
  });
});
