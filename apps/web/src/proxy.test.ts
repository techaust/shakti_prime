import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { proxy } from './proxy';
import { SECURE_SESSION_COOKIE, SESSION_COOKIE } from './session-gate';

function request(path: string, cookie?: string): NextRequest {
  const headers = new Headers();
  if (cookie !== undefined) headers.set('cookie', cookie);
  return new NextRequest(new URL(path, 'https://bos.shakti.test'), { headers });
}

describe('proxy', () => {
  it('redirects a BOS screen without a session cookie to sign-in', async () => {
    const response = await proxy(request('/leads'));
    expect(response.status).toBe(307);
    // Back to the screen after signing in (WEB-7).
    expect(response.headers.get('location')).toBe(
      'https://bos.shakti.test/sign-in?returnTo=%2Fleads',
    );
  });

  it("lets a server action's call through without a cookie, so the action answers unauthorized (WEB-7)", async () => {
    const call = new NextRequest(new URL('/calling', 'https://bos.shakti.test'), {
      method: 'POST',
      headers: { 'next-action': 'abc123' },
    });
    expect((await proxy(call)).headers.get('location')).toBeNull();
  });

  it('names the path asked for to the (bos) layout, replacing any value the browser sent', async () => {
    const response = await proxy(request('/calling', `${SESSION_COOKIE}=abc`));
    expect(response.headers.get('x-middleware-request-x-shakti-path')).toBe('/calling');
  });

  it('passes a BOS screen with a session cookie on, with a nonce policy', async () => {
    for (const name of [SESSION_COOKIE, SECURE_SESSION_COOKIE]) {
      const response = await proxy(request('/home', `${name}=abc`));
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('Content-Security-Policy')).toMatch(/'nonce-[^']+'/);
    }
  });

  it('serves public pages without a session, with a fresh nonce each time', async () => {
    const first = (await proxy(request('/sign-in'))).headers.get('Content-Security-Policy');
    const second = (await proxy(request('/sign-in'))).headers.get('Content-Security-Policy');
    expect(first).toMatch(/'nonce-[^']+'/);
    expect(first).not.toBe(second);
    expect((await proxy(request('/'))).headers.get('location')).toBeNull();
  });
});
