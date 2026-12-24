import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ClosedResponse, ErrorEnvelope } from '@shakti/contracts';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as closedRoute } from './app/closed/route';
import { GET as health } from './app/api/v1/health/route';
import { GET as localFile, PUT as localUpload } from './app/api/v1/files/local/[token]/route';
import { config, proxy } from './proxy';
import { CLOSED_FOR_HEADER, siteShut } from './site-shut';

// The maintenance answer: with the owner's switch on, no route and no page of the app runs. The
// routes are read from the folders, so a new one cannot be left out.

const APP = join(import.meta.dirname, 'app');
const SITE = 'https://bos.shakti.test';
const LOCAL_FILES = '/api/v1/files/local/x';

/** Every address the app answers: each route file and page, its parameters filled in. */
const ADDRESSES = readdirSync(APP, { recursive: true, encoding: 'utf8' })
  .map((file) => relative(APP, join(APP, file)).replaceAll('\\', '/'))
  .filter((file) => /(^|\/)(route\.ts|page\.tsx)$/.test(file))
  .map((file) =>
    `/${file}`
      .replace(/\/(route\.ts|page\.tsx)$/, '')
      .replace(/\/\([^)]+\)/g, '')
      .replace(/\[[^\]]+\]/g, 'x'),
  )
  .map((path) => (path === '' ? '/' : path))
  .filter((path) => path !== '/closed');

const ask = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(new URL(path, SITE), init);
const rewrittenTo = (response: Response) => response.headers.get('x-middleware-rewrite');
/** The closed answer as Next.js asks for it: at the address asked for, with the proxy's header. */
const answerTo = (request: NextRequest) => {
  const asker = proxy(request).headers.get(`x-middleware-request-${CLOSED_FOR_HEADER}`) ?? '';
  return closedRoute(new Request(request.url, { headers: { [CLOSED_FOR_HEADER]: asker } }));
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('siteShut', () => {
  it('is open with no value and with a plain no, and shut with anything else, a slip included', () => {
    for (const value of [undefined, '', '  ', 'no', 'NO ']) {
      expect(siteShut({ BOS_SITE_SHUT: value })).toBe(false);
    }
    for (const value of ['yes', 'true', '1', '0', 'false', 'off', 'non', 'open', 'nno']) {
      expect(siteShut({ BOS_SITE_SHUT: value })).toBe(true);
    }
  });
});

describe('while the site is shut', () => {
  it('sends every route and page of the app to the closed answer, whatever the method or headers', () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    expect(ADDRESSES.length).toBeGreaterThan(130);
    const through = ADDRESSES.filter((path) => {
      if (path === '/api/v1/health' || path === LOCAL_FILES) return false;
      const matched = unstable_doesMiddlewareMatch({ config, url: path });
      const answers = [
        proxy(ask(path)),
        proxy(ask(path, { method: 'POST', headers: { 'next-action': 'abc' }, body: '{}' })),
        proxy(ask(path, { headers: { 'next-router-prefetch': '1', cookie: 'a=b' } })),
        proxy(ask(path, { headers: { 'upstash-signature': 'signed' } })),
      ];
      return !matched || !answers.every((r) => rewrittenTo(r) === `${SITE}/closed`);
    });
    expect(through).toEqual([]);
    // An address nobody made, too.
    expect(rewrittenTo(proxy(ask('/never-made')))).toBe(`${SITE}/closed`);
  });

  it('tells a program so in the error envelope, and when to ask again', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    for (const path of [
      '/api/v1/webhooks/livekit',
      '/api/v1/workers/outbox/publish',
      '/api/auth/sign-in/email',
      '/.well-known/jwks.json',
    ]) {
      // What the caller itself says it is changes nothing.
      const headers = { [CLOSED_FOR_HEADER]: 'person' };
      const response = answerTo(ask(path, { method: 'POST', headers }));
      expect(response.status).toBe(503);
      expect(response.headers.get('retry-after')).toBe('600');
      const { error } = ErrorEnvelope.parse(await response.json());
      expect(error).toMatchObject({
        code: 'integration_unavailable',
        details: { reason: 'site_closed' },
        message: 'The site is closed for a short while. Please try again later.',
      });
    }
  });

  it('shows a person a page of its own, with no script, name, number or link', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    const response = answerTo(ask('/leads'));
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'");
    const html = await response.text();
    const seen = html.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ');
    expect(seen.replace(/\s+/g, ' ').trim()).toBe(
      'The site is closed for a short while The site is closed for a short while We are working on it. Please try again later.',
    );
    expect(html).not.toMatch(/<script|href=|src=/);
  });

  it('says so at the health address, in exactly the form the clean start reads', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    expect(rewrittenTo(proxy(ask('/api/v1/health')))).toBeNull();
    const response = health();
    expect(response.status).toBe(503);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { time } = ClosedResponse.parse(await response.json());
    expect(Math.abs(Date.now() - Date.parse(time))).toBeLessThan(5_000);
  });

  it('shuts this computer’s own file store at its route, which the proxy leaves out', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    expect(unstable_doesMiddlewareMatch({ config, url: LOCAL_FILES })).toBe(false);
    const params = { params: Promise.resolve({ token: 'x' }) };
    for (const route of [localFile, localUpload]) {
      expect((await route(new Request(`${SITE}${LOCAL_FILES}`), params)).status).toBe(503);
    }
  });
});

describe('while the site is open', () => {
  it('lets a route and a page loaded ahead through untouched, as before the switch was there', () => {
    for (const request of [
      ask('/api/v1/me'),
      ask('/api/v1/webhooks/livekit', { method: 'POST', body: '{}' }),
      ask('/push-sw.js'),
      ask('/leads', { headers: { 'next-router-prefetch': '1' } }),
      ask('/leads', { headers: { purpose: 'prefetch' } }),
    ]) {
      const response = proxy(request);
      expect([...response.headers.keys()]).toEqual(['x-middleware-next']);
    }
  });

  it('has nothing at the closed address', () => {
    expect(closedRoute(new Request(`${SITE}/closed`)).status).toBe(404);
  });

  it('serves the build’s static files without asking', () => {
    for (const url of ['/_next/static/a.js', '/_next/image?url=x', '/icon.svg']) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    }
  });
});
