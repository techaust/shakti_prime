import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The live agent evals (AU1, .github/workflows/agent-evals.yml): the owner's model key reaches the
// one step that runs the evals, never the job, the set-up actions or the install, and no
// dependency's install script runs in the job.

const root = fileURLToPath(new URL('../../../', import.meta.url));
const text = readFileSync(`${root}.github/workflows/agent-evals.yml`, 'utf8');

/** The workflow's steps, each as its own text, from one `- ` at the steps' indent to the next. */
function steps(): string[] {
  const body = text.slice(text.indexOf('    steps:\n') + '    steps:\n'.length);
  return body.split(/\n(?= {6}- )/);
}

describe('the live agent evals workflow', () => {
  it('gives the key only to the step that runs the evals', () => {
    const holders = steps().filter((s) => s.includes('ANTHROPIC_API_KEY: ${{ secrets.'));
    expect(holders).toHaveLength(1);
    expect(holders[0]).toContain("name: Run each agent's sets");
    // The job itself sets no environment, so no other step holds the key.
    expect(text).not.toMatch(/^ {4}env:/m);
    // The first step learns only whether the key is set.
    expect(steps()[0]).toContain("KEY_SET: ${{ secrets.ANTHROPIC_API_KEY != '' }}");
  });

  it('installs with no dependency script, from the lockfile, restoring no cache', () => {
    expect(text).toContain('pnpm install --frozen-lockfile --ignore-scripts');
    expect(text).not.toMatch(/cache:/);
    expect(text).toContain('persist-credentials: false');
  });
});
