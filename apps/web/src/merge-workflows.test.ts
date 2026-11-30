import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The files that define the checks (owner, 13-10-2026): the merge workflow waits for the owner's
// `checks-ok` label when a pull request changes one, and the lapse workflow takes the label off
// when a later push does. Both must name the same files, so each keeps one copy of the rule.

const root = fileURLToPath(new URL('../../../', import.meta.url));

function checksPath(workflow: string): string[] {
  const text = readFileSync(`${root}.github/workflows/${workflow}`, 'utf8');
  const start = text.indexOf('def checks_path:');
  const end = text.indexOf(';', start);
  expect(start).toBeGreaterThan(0);
  return text
    .slice(start, end + 1)
    .split('\n')
    .map((line) => line.trim());
}

describe('the checks that wait for the owner', () => {
  it('are the same files in the merge workflow and the lapse workflow', () => {
    expect(checksPath('checks-ok-lapse.yml')).toEqual(checksPath('automerge.yml'));
  });

  it('name the files of the owner’s decision', () => {
    const rule = checksPath('automerge.yml').join(' ');
    for (const part of [
      '^\\\\.github/',
      'turbo\\\\.jsonc?$',
      '(vitest|playwright)',
      'eslint\\\\.config',
      '".gitleaksignore"',
      '"pnpm-workspace.yaml"',
      'js-budget\\\\.json$',
      'lighthouserc\\\\.json$',
    ]) {
      expect(rule).toContain(part);
    }
  });

  it('wait for the owner on a change of an agent’s prompt or its live evals (AU1)', () => {
    const waits = checksRule(checksPath('automerge.yml'));
    for (const path of [
      'packages/domain/src/ai/copilot/prompt.ts',
      'packages/domain/src/ai/triage/prompt.ts',
      'packages/domain/src/ai/agent-defaults.ts',
      'packages/domain/src/ai/provider.ts',
      'packages/domain/src/ai/models.ts',
      'packages/domain/tests/fixtures/concierge-sets.ts',
      'packages/domain/scripts/eval-triage.ts',
      '.github/workflows/agent-evals.yml',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: true });
    }
    for (const path of [
      'packages/domain/src/ai/copilot/filter.ts',
      'packages/domain/src/ai/runtime.ts',
      'packages/domain/tests/fixtures/ask-data.ts',
      'packages/domain/scripts/machines-docs.ts',
      'apps/web/src/components/agents/agents-screen.tsx',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: false });
    }
  });
});

/**
 * The rule as a predicate, read from its jq: each `test("…")` a regular expression and each
 * `. == "…"` an exact name (jq's string escapes are JSON's), any one of them enough.
 */
function checksRule(lines: string[]): (path: string) => boolean {
  const parts = lines.flatMap((line): ((path: string) => boolean)[] => {
    const tested = /test\(("(?:[^"\\]|\\.)*")\)/.exec(line);
    if (tested?.[1] !== undefined) {
      const pattern = new RegExp(JSON.parse(tested[1]) as string);
      return [(path) => pattern.test(path)];
    }
    const named = /\. == ("(?:[^"\\]|\\.)*")/.exec(line);
    if (named?.[1] !== undefined) {
      const name = JSON.parse(named[1]) as string;
      return [(path) => path === name];
    }
    return [];
  });
  expect(parts.length).toBe(lines.length - 1);
  return (path) => parts.some((part) => part(path));
}
