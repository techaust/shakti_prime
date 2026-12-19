import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// `apps/web/amplify.jsonc` (docs/03-roadmap-appendix/new-deployment.md §3.8): the app as Amplify
// knows it. Its comments are whole lines starting `//`; everything else is strict JSON.
const text = readFileSync(fileURLToPath(new URL('../../amplify.jsonc', import.meta.url)), 'utf8');
const json = text
  .split('\n')
  .filter((line) => !line.trimStart().startsWith('//'))
  .join('\n');

describe('amplify.jsonc', () => {
  it('is strict JSON once its comment lines are left out, with no trailing comma', () => {
    expect(() => JSON.parse(json) as unknown).not.toThrow();
    expect(json).not.toMatch(/,\s*[}\]]/);
  });

  it('names the app, its two environments and the adapter’s output, and no backend', () => {
    expect(JSON.parse(json)).toEqual({
      name: 'shakti-prime',
      deploy: {
        install: 'pnpm install --frozen-lockfile',
        build: 'npx @aws-amplifygen3/adapter-nextjs',
        output_directory: '.amplify',
      },
      env: { production: {}, preview: {} },
    });
  });

  it('holds no value of any variable, plain or secret', () => {
    expect(text).not.toMatch(/[A-Z][A-Z0-9]*_[A-Z0-9_]+\s*[=:]/);
  });
});
