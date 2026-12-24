import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AUTOMATION, assertPerson, processTerminal } from './starter';

const here = dirname(fileURLToPath(import.meta.url));
const person = { isPerson: true, say: () => undefined, ask: () => Promise.resolve('') };
const codeOf = (run: () => unknown): unknown => {
  try {
    run();
  } catch (error) {
    return (error as { code?: unknown }).code;
  }
  return undefined;
};

describe('assertPerson', () => {
  it('lets a person at a terminal through', () => {
    expect(
      codeOf(() => {
        assertPerson({ PATH: '/bin', CI: '' }, person);
      }),
    ).toBeUndefined();
  });

  it.each([...AUTOMATION])('refuses where %s is set, in any capitals', (name) => {
    for (const written of [name, name.toLowerCase()]) {
      expect(
        codeOf(() => {
          assertPerson({ [written]: 'x' }, person);
        }),
      ).toBe('automated');
    }
  });

  it('refuses this very process, which an agent or a workflow runs', () => {
    expect(
      codeOf(() => {
        assertPerson(process.env, person);
      }),
    ).toBe('automated');
  });
});

describe('processTerminal', () => {
  it('is no person behind a pipe, or with the answers in a file', () => {
    const script = `import { processTerminal } from ${JSON.stringify(join(here, 'starter.ts'))};
      process.stderr.write(String(processTerminal().isPerson));`;
    const run = spawnSync(
      process.execPath,
      ['--import', 'tsx', '--input-type=module', '-e', script],
      { cwd: join(here, '../..'), encoding: 'utf8', input: 'remove 19 records\n' },
    );
    expect(run.stderr).toBe('false');
  });

  it('needs both the screen and the keyboard to be a terminal', () => {
    const at = (input: boolean, output: boolean) =>
      processTerminal(
        Object.assign(new PassThrough(), { isTTY: input }),
        Object.assign(new PassThrough(), { isTTY: output }),
      ).isPerson;
    expect([at(true, true), at(true, false), at(false, true)]).toEqual([true, false, false]);
  });
});
