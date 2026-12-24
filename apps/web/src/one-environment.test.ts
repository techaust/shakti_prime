import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Production is the only hosted environment (DECISIONS, 20-12-2026). The dropped ones had addresses,
// buckets, workflow inputs and switches of their own; none of those exact words comes back into a
// file that lives. The bare word "preview" is never looked for: a quote, an import and an order
// have one. The documents join this list when they are rewritten (docs/runs/phase7/production-only.md).

const root = fileURLToPath(new URL('../../../', import.meta.url));
const DROPPED = [
  'preview.shaktiprime.com',
  'staging.shaktiprime.com',
  'shakti-prime-preview-files',
  'shakti-prime-staging',
  'shakti-prime-trial',
  'load-test-preview',
  '--env preview',
  '-Environment preview',
  'environment=preview',
  'environment: preview',
  'BOS_ENVIRONMENT=staging',
  'BOS_ENVIRONMENT=dev',
  '--staging-ref',
  'PREVIEW_PROJECT_REF',
  'name (staging)',
];

/**
 * Files that say the words to refuse them, or that belong to somebody else, each with its reason.
 * `docs` is history and the pages still to be rewritten; the change log and the migrations are history.
 */
const LEFT_OUT = [
  'docs/',
  'CHANGELOG.md',
  'CLAUDE.md',
  'AGENTS.md',
  'packages/db/migrations/',
  'tools/pc-setup/claude-memory/',
  // The lead deletes the skill with its lines in CLAUDE.md.
  '.claude/skills/migrate-hosted/',
  // This list, and the tests that see the words refused.
  'apps/web/src/one-environment.test.ts',
  'apps/web/src/files/infra-template.test.ts',
  'tools/load/lib/target.test.mjs',
];

const living = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
})
  .trim()
  .split('\n')
  .filter((file) => !LEFT_OUT.some((left) => file === left || file.startsWith(left)))
  .filter((file) => /\.(m?[jt]sx?|cjs|jsonc?|ya?ml|md|ps1|sh|sql|example|html|css)$/.test(file));

describe('the one hosted environment', () => {
  it('is the only one that a living file names', () => {
    expect(living.length).toBeGreaterThan(2000);
    const found = living.flatMap((file) => {
      let text: string;
      try {
        text = readFileSync(`${root}${file}`, 'utf8');
      } catch {
        // Deleted, and not yet committed so.
        return [];
      }
      return DROPPED.filter((word) => text.includes(word)).map((word) => `${file}: ${word}`);
    });
    expect(found).toEqual([]);
  });
});
