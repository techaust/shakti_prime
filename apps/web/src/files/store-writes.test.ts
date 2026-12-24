import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/*
 * No file without its row (docs/04-architecture.md §9): an erasure, a retention period and the
 * clean start all find a file by its row, so bytes go under a key only where the row that answers
 * for them stands already. The one place that does it is `packages/domain/src/files/row-first.ts`;
 * a `put` on a file store anywhere else fails here until someone says why it is safe.
 */

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

/** The folders whose code may reach a file store; tests and the journeys' seeds are left out. */
const SOURCES = [
  'apps/web/src',
  'apps/web/scripts',
  'apps/voice-agent/src',
  'apps/tally-connector/src',
  'packages/domain/src',
  'packages/db/src',
  'packages/voice/src',
  'packages/contracts/src',
  'tools',
];

/** Every other place that may name `put` on a store, each with why its row is there first. */
const ALLOWED: Readonly<Record<string, string>> = {
  'packages/domain/src/files/row-first.ts': 'the one place: the row, then the bytes',
  'apps/web/src/files/local-route.ts':
    'a developer’s stand-in for a signed upload: the address is signed only for a row that exists',
  'tools/load/seed/volume.ts':
    'the load test’s stand-in for a browser’s upload, under the key its row was just given',
};

function sourcesUnder(folder: string): string[] {
  return readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .map((name) => `${folder}/${name.split(sep).join('/')}`)
    .filter((path) => /\.(?:ts|tsx|mts|mjs|js)$/.test(path))
    .filter((path) => !/(?:^|\/)(?:node_modules|dist|\.next|test)\/|\.test\.|\.d\.ts$/.test(path));
}

/**
 * A store's `put`, however it is reached: `store.put(`, `store?.put(`, `store.put.bind(`,
 * `store['put']`, or `put` taken out of it (`const { put } = store`).
 */
const PUT = /\.\s*put\b(?!\s*:)|\[\s*['"`]put['"`]\s*\]|\{[^{}]*\bput\b[^{}]*\}\s*=[^=>]/;
/** The S3 client's own upload, which only the store may send. */
const UPLOAD = /\b(?:PutObjectCommand|CopyObjectCommand|CreateMultipartUploadCommand)\b/;

/** The code of a file without its comments, so a sentence about `put()` is no call. */
function codeOf(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|\s)\/\/.*$/gm, '$1');
}

const writers = SOURCES.flatMap(sourcesUnder).filter((path) => PUT.test(codeOf(path)));

describe('bytes under a key of their own (no file without its row)', () => {
  it('are put in one place, after their row', () => {
    expect(writers.filter((path) => !(path in ALLOWED))).toEqual([]);
  });

  it('are found however the store’s `put` is written', () => {
    for (const code of [
      'await store.put(key, bytes, type);',
      'await deps.store?.put(key, bytes, type);',
      'const save = store.put.bind(store);',
      "await store['put'](key, bytes, type);",
      'const { put, get } = store;',
    ]) {
      expect(PUT.test(code), code).toBe(true);
    }
    expect(PUT.test('await put(slot, bytes);')).toBe(false);
  });

  it('reach S3 through the store alone', () => {
    const uploads = SOURCES.flatMap(sourcesUnder).filter((path) => UPLOAD.test(codeOf(path)));
    expect(uploads).toEqual(['apps/web/src/files/s3-store.ts']);
  });

  it('are excused nowhere that puts none', () => {
    for (const path of Object.keys(ALLOWED)) expect(writers, path).toContain(path);
  });
});
