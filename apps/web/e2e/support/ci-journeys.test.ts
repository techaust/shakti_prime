import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { JOURNEY_SERVER_ENV } from '../setup/server-env';

// What ci.yml repeats of the journeys and of the load harness, held to their sources: the time
// limits that must keep their order, the settings the journeys' server starts with, and the files
// whose change runs the load harness.

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const CI = read('.github/workflows/ci.yml');

/** The lines of a job, from `  <name>:` to the next job. */
function job(name: string): string {
  const lines = CI.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  expect(start).toBeGreaterThan(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}[a-z0-9-]+:$/.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/** The lines of the step whose name starts with `name`, to the next step. */
function step(text: string, name: string): string {
  const found = text.split(/\n(?= {6}- )/).find((s) => s.startsWith(`      - name: ${name}`));
  if (found === undefined) throw new Error(`no step ${name}`);
  return found;
}

/** Every file under a folder, by its path from the repository root. */
function filesUnder(folder: string): string[] {
  return readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

describe('the journeys’ time limits', () => {
  it('end the run with its report before its step, and the step before the job', () => {
    const e2e = job('e2e');
    const minutes = (text: string): number => Number(/timeout-minutes: (\d+)/.exec(text)?.[1]);
    const run = Number(
      /globalTimeout: .* : (\d+) \* 60_000/.exec(read('apps/web/playwright.config.ts'))?.[1],
    );
    expect([run, minutes(step(e2e, 'Journeys, axe')), minutes(e2e)]).toEqual([30, 31, 35]);
  });
});

describe('the journeys’ server in CI', () => {
  it('starts with the settings of server-env.ts', () => {
    const e2e = job('e2e');
    const start = step(e2e, 'Start the app');
    const given: Record<string, string> = {};
    // The job's own variables, the step's, and those written on the command itself.
    for (const [, name, value] of `${e2e.split('\n    steps:')[0] ?? ''}\n${start}`.matchAll(
      /^ {6,10}([A-Z][A-Z0-9_]*): (.+)$/gm,
    )) {
      if (name !== undefined && value !== undefined) given[name] = value;
    }
    const command = start.split('\n').find((line) => line.includes('next start')) ?? '';
    for (const [, name, value] of command.matchAll(/([A-Z][A-Z0-9_]*)=(\S+)/g)) {
      if (name !== undefined && value !== undefined) given[name] = value;
    }
    expect(given).toMatchObject(JOURNEY_SERVER_ENV);
  });
});

describe('the load harness in CI', () => {
  const patterns = (() => {
    const lines = job('changes').split('\n');
    const start = lines.findIndex((line) => line.trim() === 'LOAD_PATHS: |-');
    const end = lines.findIndex((line, i) => i > start && !line.startsWith('            '));
    return lines.slice(start + 1, end).map((line) => line.trim());
  })();

  /** The paths among these that CI's own `grep` picks. */
  function picked(paths: readonly string[]): string[] {
    const args = ['-E', ...patterns.flatMap((pattern) => ['-e', pattern])];
    const result = spawnSync('grep', args, { input: paths.join('\n'), encoding: 'utf8' });
    return result.stdout.split('\n').filter((line) => line !== '');
  }

  it('runs for every file of the app its seed imports', () => {
    const seed = filesUnder('tools/load/seed').filter((path) => /(?<!\.test)\.ts$/.test(path));
    const domain = filesUnder('packages/domain/src').filter((path) =>
      /(?<!\.test)\.ts$/.test(path),
    );
    const needed = new Set<string>();
    for (const file of seed) {
      for (const [, names = '', from = ''] of read(file).matchAll(
        /^import (?:type )?\{([^}]*)\} from '(\.\.\/\.\.\/\.\.\/[^']+)';/gm,
      )) {
        const path = relative(root, join(root, dirname(file), from)).replaceAll('\\', '/');
        if (path === 'packages/domain/src/index') {
          // The package's index names everything: the file that declares each name is what counts.
          for (const name of names.split(',').map((n) => n.trim().replace(/^type /, ''))) {
            if (name === '') continue;
            const declares = new RegExp(
              `^export (?:async )?(?:const|function|class) ${name}\\b`,
              'm',
            );
            const source = domain.find((candidate) => declares.test(read(candidate)));
            expect(source, name).toBeDefined();
            needed.add(source ?? '');
          }
        } else if (path !== 'packages/contracts/src/index') {
          needed.add(`${path}.ts`);
        }
      }
    }
    expect(needed.size).toBeGreaterThan(30);
    for (const path of needed) expect(existsSync(join(root, path)), path).toBe(true);
    expect([...needed].filter((path) => !picked([...needed]).includes(path))).toEqual([]);
  });

  it('runs for every action and page its scenarios call', () => {
    const scenarios = filesUnder('tools/load/scenarios').map(read).join('\n');
    const named = [...scenarios.matchAll(/^const (?:[A-Z]+_)?ACTIONS = \[([^\]]*)\]/gm)].flatMap(
      (list) => [...(list[1] ?? '').matchAll(/'(\w+)'/g)].map((m) => m[1] ?? ''),
    );
    expect(named.length).toBeGreaterThan(15);
    const actions = filesUnder('apps/web/src/actions');
    const needed = named.map((name) => {
      const declares = new RegExp(`^export async function ${name}\\b`, 'm');
      return actions.find((path) => declares.test(read(path))) ?? `no action ${name}`;
    });
    const pages = ['calling', 'home', 'imports/new', 'imports/[entityId]/[jobId]', 'orders/new'];
    needed.push(...[...pages, 'quotes/new'].map((p) => `apps/web/src/app/(bos)/${p}/page.tsx`));
    needed.push('apps/web/src/app/api/v1/ingest/leads/route.ts', 'tools/load/run.js');
    for (const path of needed) expect(existsSync(join(root, path)), path).toBe(true);
    expect(needed.filter((path) => !picked(needed).includes(path))).toEqual([]);
  });

  it('does not run for the rest of the app', () => {
    expect(
      picked([
        'apps/web/src/actions/hr.ts',
        'apps/web/src/app/(bos)/quotes/page.tsx',
        'apps/web/src/app/(bos)/procurement/orders/new/page.tsx',
        'packages/domain/src/commands/crm/tags.ts',
        'docs/tools/load/notes.md',
        '',
      ]),
    ).toEqual([]);
  });

  it('fails the step on anything but a missed threshold', () => {
    const run = step(job('load'), 'Every scenario, once and briefly');
    const line = run.split('\n').find((l) => l.includes('k6 run')) ?? '';
    const exit = (code: number): number | null =>
      spawnSync('bash', ['-e', '-c', `k6() { return ${String(code)}; }\n${line}`]).status;
    expect([exit(0), exit(99), exit(107), exit(1)]).toEqual([0, 0, 1, 1]);
    expect(run).toContain('node tools/load/check-harness.mjs "$LOAD_RESULTS_DIR"');
  });
});
