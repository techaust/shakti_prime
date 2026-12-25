import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import en from '../../../../messages/en.json';
import { contentSecurityPolicy } from '../../../csp';
import { ERROR_WORDS_PATH, errorWordsHref } from '../../../i18n/error-words-file';
import { proxy } from '../../../proxy';
import { GET } from './route';

const ask = (file: string) =>
  GET(new Request(`https://bos.shakti.test${ERROR_WORDS_PATH}/${file}`), {
    params: Promise.resolve({ file }),
  });
const name = errorWordsHref().slice(ERROR_WORDS_PATH.length + 1);

describe('the file of error sentences', () => {
  it('answers every sentence under the name its content gives, to be kept for a year', async () => {
    expect(name).toMatch(/^[0-9a-f]{16}\.json$/);
    const response = await ask(name);
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable');
    expect(await response.json()).toEqual(en.errors);
  });

  it('answers another version with nothing, and nobody keeps that', async () => {
    const response = await ask('0123456789abcdef.json');
    expect(response.status).toBe(404);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.text()).toBe('');
  });

  it('is served at the address the pages name, with or without a session', async () => {
    expect(decodeURIComponent(new URL('./route.ts', import.meta.url).pathname)).toMatch(
      new RegExp(`/app${ERROR_WORDS_PATH}/\\[file\\]/route\\.ts$`),
    );
    for (const cookie of [undefined, 'shakti.session_token=abc']) {
      const headers = new Headers(cookie === undefined ? {} : { cookie });
      const asked = new NextRequest(new URL(errorWordsHref(), 'https://bos.shakti.test'), {
        headers,
      });
      expect((await proxy(asked)).headers.get('location')).toBeNull();
    }
  });

  it('is one the content policy of the pages lets the browser ask for', () => {
    expect(errorWordsHref()).toMatch(/^\/[a-z]/);
    expect(contentSecurityPolicy('n', false, undefined, [], [])).toMatch(/connect-src 'self'/);
  });

  it('holds whole sentences only: none has a value to fill in, since the file is not formatted', () => {
    const withValues = Object.entries(en.errors).filter(
      ([, sentence]) => typeof sentence !== 'string' || /[{}<>]|''/.test(sentence),
    );
    expect(withValues).toEqual([]);
  });
});
