import { readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ClosedResponse, ErrorEnvelope } from '@shakti/contracts';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as health } from './app/api/v1/health/route';
import { GET as localFile, PUT as localUpload } from './app/api/v1/files/local/[token]/route';
import { config, proxy } from './proxy';
import { SITE_CLOSED, siteShut } from './site-shut';

// The maintenance answer: with the owner's switch on the proxy answers itself, so no route and no
// page of the app runs. The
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
  .map((path) => (path === '' ? '/' : path));

const ask = (path: string, init?: ConstructorParameters<typeof NextRequest>[1]) =>
  new NextRequest(new URL(path, SITE), init);
/** What sends a request on to a route or a page: only an answer of the proxy's own has neither. */
const passedOn = (response: Response) =>
  response.headers.has('x-middleware-next') || response.headers.has('x-middleware-rewrite');

const METHODS = ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'];
/** What a browser, a queue or a caller sends beside the address; none opens a way in. */
const CALLERS: Record<string, string>[] = [
  {},
  { cookie: '__Host-shakti-session=signed-in' },
  // A part of a page, a page loaded ahead, and a screen's own call.
  { rsc: '1', 'next-router-state-tree': '%5B%22%22%5D' },
  { rsc: '1', 'next-router-prefetch': '1', 'next-router-segment-prefetch': '/_tree' },
  { purpose: 'prefetch' },
  { 'next-action': 'abc' },
  { 'upstash-signature': 'signed' },
  { 'x-middleware-subrequest': 'src/proxy:src/proxy:src/proxy:src/proxy:src/proxy' },
];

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
  it('answers for every route and page of the app itself, whatever the method or headers', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    expect(ADDRESSES.length).toBeGreaterThan(130);
    // An address nobody made, too, and the one the closed answer once had.
    const asked = [...ADDRESSES, '/never-made', '/closed'].filter(
      (path) => path !== '/api/v1/health' && path !== LOCAL_FILES,
    );
    const through: string[] = [];
    for (const path of asked) {
      if (!unstable_doesMiddlewareMatch({ config, url: path })) through.push(path);
      for (const method of METHODS) {
        for (const headers of CALLERS) {
          const response = await proxy(ask(path, { method, headers }));
          if (passedOn(response) || response.status !== 503) {
            through.push(`${method} ${path} ${Object.keys(headers).join(' ')}`);
          }
        }
      }
    }
    expect(through).toEqual([]);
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
      const headers = { 'next-action': 'abc', accept: 'text/html' };
      const response = await proxy(ask(path, { method: 'POST', headers }));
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
    const response = await proxy(ask('/leads'));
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

  // A form that is sent before the page's own script stands is a page's request: no action is named.
  it('gives a screen’s own call the word the screen has a sentence for, and a form sent as a page the page', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    const call = await proxy(ask('/leads', { method: 'POST', headers: { 'next-action': 'abc' } }));
    expect(call.status).toBe(503);
    // Next.js reads the words of a failed call only from this type, written exactly so.
    expect(call.headers.get('content-type')).toBe('text/plain');
    expect(call.headers.get('cache-control')).toBe('no-store');
    await expect(call.text()).resolves.toBe(SITE_CLOSED);
    const page = await proxy(ask('/sign-in', { method: 'POST', body: 'email=x' }));
    expect(page.headers.get('content-type')).toMatch(/^text\/html/);
  });

  it('says so at the health address, in exactly the form the clean start reads', async () => {
    vi.stubEnv('BOS_SITE_SHUT', 'yes');
    expect(passedOn(await proxy(ask('/api/v1/health')))).toBe(true);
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
  it('lets a route and a page loaded ahead through untouched, as before the switch was there', async () => {
    for (const request of [
      ask('/api/v1/me'),
      ask('/api/v1/webhooks/livekit', { method: 'POST', body: '{}' }),
      ask('/push-sw.js'),
      ask('/leads', { headers: { 'next-router-prefetch': '1' } }),
      ask('/leads', { headers: { purpose: 'prefetch' } }),
    ]) {
      const response = await proxy(request);
      expect([...response.headers.keys()]).toEqual(['x-middleware-next']);
    }
  });

  it('serves the build’s static files without asking', () => {
    for (const url of ['/_next/static/a.js', '/_next/image?url=x', '/icon.svg']) {
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
    }
  });
});
