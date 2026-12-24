import { readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BOS_PREFIXES,
  isBosPath,
  expiredSignInPath,
  needsSignIn,
  PATH_HEADER,
  safeReturnAddress,
  safeReturnPath,
  signInPath,
  SECURE_SESSION_COOKIE,
  SESSION_COOKIE,
} from './session-gate';

const bosDir = join(dirname(fileURLToPath(import.meta.url)), 'app', '(bos)');

const jar =
  (cookies: Record<string, string>) =>
  (name: string): string | undefined =>
    cookies[name];

describe('the BOS route list', () => {
  it('names every folder of the (bos) route group, so no screen skips the proxy check', () => {
    const folders = readdirSync(bosDir).filter((name) =>
      statSync(join(bosDir, name)).isDirectory(),
    );
    const prefixes: readonly string[] = BOS_PREFIXES;
    expect(folders.map((f) => `/${f}`).filter((p) => !prefixes.includes(p))).toEqual([]);
  });

  it('matches a screen and the screens under it, not a public page that shares a prefix', () => {
    expect(isBosPath('/home')).toBe(true);
    expect(isBosPath('/leads/new')).toBe(true);
    expect(isBosPath('/admin/users')).toBe(true);
    expect(isBosPath('/homepage')).toBe(false);
    expect(isBosPath('/sign-in')).toBe(false);
    expect(isBosPath('/')).toBe(false);
  });
});

describe('needsSignIn', () => {
  it('sends a BOS screen without a session cookie to sign-in', () => {
    expect(needsSignIn('/home', jar({}))).toBe(true);
    expect(needsSignIn('/leads', jar({ theme: 'dark' }))).toBe(true);
    expect(needsSignIn('/admin/users', jar({ [SESSION_COOKIE]: '' }))).toBe(true);
  });

  it('lets a request with either session cookie through to the full check', () => {
    expect(needsSignIn('/home', jar({ [SESSION_COOKIE]: 'abc' }))).toBe(false);
    expect(needsSignIn('/home', jar({ [SECURE_SESSION_COOKIE]: 'abc' }))).toBe(false);
  });

  it("lets a server action's call through, so the action answers unauthorized itself (WEB-7)", () => {
    expect(needsSignIn('/calling', jar({}), true)).toBe(false);
    expect(needsSignIn('/calling', jar({}), false)).toBe(true);
  });

  it('leaves public pages alone', () => {
    for (const path of ['/', '/sign-in', '/forgot-password', '/set-password', '/two-factor']) {
      expect(needsSignIn(path, jar({}))).toBe(false);
    }
  });
});

/**
 * Addresses that start like a BOS screen, or like nothing at all, and that a browser takes
 * elsewhere: it folds `..`, reads a backslash as a slash, drops tabs and line breaks, and takes
 * what follows `//` for another site (the review of vs-public, S1).
 */
const ELSEWHERE = [
  '/leads/..//evil.example',
  '/leads/../..//evil.example/x',
  '/leads/%2e%2e//evil.example',
  '/home/x/../..//evil.example/sign-in',
  '/leads/%2E%2E//evil.example',
  '/leads/.%2e//evil.example',
  '/leads/././..//evil.example',
  '/leads/..///evil.example',
  '/leads/..//user:word@evil.example',
  '//user@evil.example/leads',
  '///evil.example/leads',
  '/leads//evil.example',
  '/leads/..\\\\evil.example',
  '/leads/..\\/evil.example',
  '/leads/../\t/evil.example',
  '/leads/..\n//evil.example',
  '/leads/..\r//evil.example',
  '/\t/evil.example/leads',
  '/leads/..%2f%2fevil.example',
  '/leads/..%2F/evil.example',
  '/leads/%2f%2fevil.example',
  '/leads/..%5c%5cevil.example',
  '/leads/%252e%252e%252f%252fevil.example',
  '/leads/..%09//evil.example',
  '/leads/%0d%0aLocation:%20evil.example',
  '/leads/../sign-in',
  '/leads/../api/v1/health',
  '/leads/../../',
  '/leads/%2e%2e/two-factor',
  '/leads@evil.example',
  '/leads:80',
  '/%6ceads',
  'javascript:alert(1)//leads',
  '/leads/\uff0f\uff0fevil.example',
  '/leads/\uff0e\uff0e//evil.example',
  '/leads/\u2025//evil.example',
  '/leads/..\u2215\u2215evil.example',
  '/leads/%ef%bc%8f%ef%bc%8fevil.example',
  '/leads/%c0%af%c0%afevil.example',
  `/leads/${'x'.repeat(3_000)}`,
  `/leads/${'../'.repeat(900)}/evil.example`,
];

/** Where a browser on our site goes when it is given this address. */
const lands = (address: string) => new URL(address, 'https://bos.example/sign-in');

describe('safeReturnPath', () => {
  it.each(ELSEWHERE)('answers /home for %j, which a browser takes elsewhere', (raw) => {
    expect(safeReturnPath(raw)).toBe('/home');
  });

  it('judges and answers the folded path, which folds to itself', () => {
    for (const [raw, path] of [
      ['/leads/../calling', '/calling'],
      ['/leads/./3', '/leads/3'],
      ['/leads/new/..', '/leads/'],
      ['/admin/agents/agent:copilot', '/admin/agents/agent:copilot'],
      ['/admin/agents/agent%3Acopilot', '/admin/agents/agent%3Acopilot'],
    ] as const) {
      expect(safeReturnPath(raw)).toBe(path);
      expect(safeReturnPath(path)).toBe(path);
      expect(lands(path).origin).toBe('https://bos.example');
      expect(lands(path).pathname).toBe(path);
    }
  });

  it('answers /home for what is no text: an address that names the screen twice (S3)', () => {
    for (const raw of [['/leads', '/home'], ['//evil.example'], null, 3, {}]) {
      expect(safeReturnPath(raw)).toBe('/home');
      expect(safeReturnAddress(raw)).toBe('/home');
    }
  });

  it('keeps a BOS screen on this site', () => {
    expect(safeReturnPath('/leads')).toBe('/leads');
    expect(safeReturnPath('/admin/users?q=1#top')).toBe('/admin/users');
  });

  it('answers /home for anything else', () => {
    for (const raw of [
      undefined,
      '',
      'leads',
      '//evil.example/home',
      '/\\evil.example',
      'https://evil.example/home',
      '/sign-in',
      '/api/v1/health',
      '/home /x',
    ]) {
      expect(safeReturnPath(raw)).toBe('/home');
    }
  });
});

describe('safeReturnAddress', () => {
  it.each(ELSEWHERE)('answers /home for %j, with a query or without', (raw) => {
    expect(safeReturnAddress(raw)).toBe('/home');
    expect(safeReturnAddress(`${raw}?q=pump`)).toBe('/home');
  });

  it('keeps the query and the fragment with the folded path', () => {
    expect(safeReturnAddress('/leads/../calling?view=mine&view=late#//evil.example')).toBe(
      '/calling?view=mine&view=late#//evil.example',
    );
    expect(safeReturnAddress('/leads?q=a%20b%26c&from=..//evil.example')).toBe(
      '/leads?q=a+b%26c&from=..%2F%2Fevil.example',
    );
  });

  it('keeps the query of a BOS screen, as fields, and its place on the page', () => {
    expect(safeReturnAddress('/leads/board?pipeline=farmer_pumps&show=won#top')).toBe(
      '/leads/board?pipeline=farmer_pumps&show=won#top',
    );
    expect(safeReturnAddress('/leads')).toBe('/leads');
    expect(safeReturnAddress('/leads?next=//evil.example')).toBe('/leads?next=%2F%2Fevil.example');
  });

  it('answers /home, without a query, for anything else', () => {
    for (const raw of [
      undefined,
      '//evil.example/home?a=1',
      'https://evil.example/home?a=1',
      '/sign-in?reason=no_access',
      '/home /x?a=1',
      '/\\evil.example?a=1',
    ]) {
      expect(safeReturnAddress(raw)).toBe('/home');
    }
  });
});

describe('signInPath', () => {
  it('brings the person back to the BOS screen they were on, and says why when asked', () => {
    expect(signInPath('/leads/3/abc')).toBe('/sign-in?returnTo=%2Fleads%2F3%2Fabc');
    expect(signInPath('/calling', 'session_ended')).toBe(
      '/sign-in?reason=session_ended&returnTo=%2Fcalling',
    );
  });

  it("brings a salary sheet's download back to its month, not to a file it can no longer name", () => {
    // The company and the version are in the query, which no way back carries: an empty page.
    expect(signInPath('/hr/salary-sheets/2026-09/file')).toBe(
      '/sign-in?returnTo=%2Fhr%2Fsalary-sheets%2F2026-09',
    );
    // An order's PDF is named by its path alone, so it opens after signing in.
    expect(signInPath('/procurement/orders/abc/pdf')).toBe(
      '/sign-in?returnTo=%2Fprocurement%2Forders%2Fabc%2Fpdf',
    );
  });

  it('never returns to another site or a public page', () => {
    expect(signInPath('/home')).toBe('/sign-in');
    expect(signInPath('//evil.example/home')).toBe('/sign-in');
    expect(signInPath('/sign-in', 'session_ended')).toBe('/sign-in?reason=session_ended');
  });
});

describe('expiredSignInPath', () => {
  it('sends an ended session to sign-in with the reason, back to the screen the proxy named', () => {
    expect(expiredSignInPath(new Headers({ [PATH_HEADER]: '/leads/new' }))).toBe(
      '/sign-in?reason=session_ended&returnTo=%2Fleads%2Fnew',
    );
  });

  it('goes home afterwards without the header, and never to another site', () => {
    expect(expiredSignInPath(new Headers())).toBe('/sign-in?reason=session_ended');
    expect(expiredSignInPath(new Headers({ [PATH_HEADER]: '//evil.example/leads' }))).toBe(
      '/sign-in?reason=session_ended',
    );
  });
});
