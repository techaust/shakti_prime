import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { JOURNEY_SERVER_ENV } from '../setup/server-env';
import { JOURNEY_PARTS, partTestMatch, specFiles } from './parts';

// What ci.yml repeats of the journeys, the security suite and the load harness, held to their
// sources: the time limits that must keep their order, the settings the journeys' server starts
// with, the parts the journeys and the suite are split into, and the files whose change runs the
// load harness.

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
    const [journeys, whole] = [minutes(step(e2e, 'Journeys, axe')), minutes(e2e)];
    expect(run).toBeLessThan(journeys);
    // The job's minutes count its set-up too, 7.4 at the longest in 30 green jobs of 12-2026: with
    // less than 8 between the two, the job is cut first, and leaves no report.
    expect(whole - journeys).toBeGreaterThanOrEqual(8);
    // A part's own journeys take about 9 minutes: a slow runner still has twice that.
    expect(run).toBeGreaterThanOrEqual(20);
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

describe('the journeys’ parts in CI', () => {
  const folder = join(root, 'apps/web/e2e');
  const every = specFiles(folder).map((file) => `${folder}/${file}`.replaceAll('\\', '/'));

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  /** The files each project with journeys runs, as playwright.config.ts answers for a part. */
  async function projects(part: string): Promise<Map<string, unknown>> {
    vi.resetModules();
    vi.stubEnv('E2E_PART', part);
    vi.spyOn(process, 'loadEnvFile').mockImplementation(() => undefined);
    const { default: config } = await import('../../playwright.config');
    const journeys = (config.projects ?? []).filter((project) => project.name !== 'setup');
    return new Map(journeys.map((project) => [project.name ?? '', project.testMatch]));
  }

  it('are cut from every file Playwright would run', () => {
    // Playwright's own rule for a spec, wider than the parts' `*.spec.ts`: a file under any of its
    // other names would run on a developer's machine and in no part.
    const taken = filesUnder('apps/web/e2e')
      .map((path) => path.slice('apps/web/e2e/'.length))
      .filter(
        (path) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(path) && !path.startsWith('support/'),
      );
    expect(specFiles(folder)).toEqual(taken.sort());
  });

  it('together are every spec, and none is in two', () => {
    const parts = JOURNEY_PARTS.map((part) => partTestMatch(folder, part) ?? []);
    for (const files of parts) expect(files.length).toBeGreaterThan(20);
    // Sorted alike, so a file in two parts, or in none, is a difference.
    expect(parts.flat().sort()).toEqual([...every].sort());
    expect(new Set(parts.flat()).size).toBe(every.length);
  });

  it('are what every project runs, and each project runs every part', async () => {
    const e2e = job('e2e');
    const listed = (name: string): string[] =>
      (new RegExp(`^ {8}${name}: \\[(.+)\\]$`, 'm').exec(e2e)?.[1] ?? '').split(', ');
    expect(listed('part')).toEqual([...JOURNEY_PARTS]);
    // Nothing is taken out of the matrix, and the step hands its part and project to the runner.
    expect(e2e).not.toMatch(/^ {8}(?:exclude|include):/m);
    const run = step(e2e, 'Journeys, axe');
    expect(run).toContain('E2E_PART: ${{ matrix.part }}');
    expect(run).toContain('playwright test --project=${{ matrix.project }}\n');
    for (const part of JOURNEY_PARTS) {
      const given = await projects(part);
      expect([...given.keys()]).toEqual(listed('project'));
      for (const files of given.values()) expect(files).toEqual(partTestMatch(folder, part));
    }
  });

  it('are left out where no part is named, and a wrong name stops the run', async () => {
    for (const files of (await projects('')).values()) expect(files).toBeUndefined();
    await expect(projects('3')).rejects.toThrow('E2E_PART is "3"');
  });
});

describe('the security suite’s parts in CI', () => {
  const parts = job('security-part');
  const judge = job('security');

  it('are every workspace that has a security suite, once each or in all its halves', () => {
    const workspaces = ['apps', 'packages']
      .flatMap((folder) =>
        readdirSync(join(root, folder)).map((name) => `${folder}/${name}/package.json`),
      )
      .filter((path) => existsSync(join(root, path)))
      .map((path) => JSON.parse(read(path)) as { name: string; scripts?: Record<string, string> })
      .filter((manifest) => manifest.scripts?.['test:security'] !== undefined)
      .map((manifest) => manifest.name);
    const run = [
      ...parts.matchAll(/^ {12}workspace: '?([^'\n]+)'?$(?:\n {12}half: -- --shard=(\d\/\d)$)?/gm),
    ].map(([, name = '', half]) => ({ name, half }));
    expect(run).toHaveLength(4);
    expect([...new Set(run.map(({ name }) => name))].sort()).toEqual([...workspaces].sort());
    for (const name of workspaces) {
      const halves = run.filter((part) => part.name === name).map(({ half }) => half);
      if (halves.length === 1) expect(halves).toEqual([undefined]);
      else expect(halves).toEqual(halves.map((_, i) => `${i + 1}/${halves.length}`));
    }
    expect(parts).toContain(
      'run: pnpm test:security --filter=${{ matrix.workspace }} ${{ matrix.half }}\n',
    );
    expect(parts).toContain('run: pnpm db:verify');
    expect(parts).not.toContain('continue-on-error');
  });

  it('are judged by the check the ruleset names, which passes only when all succeeded', () => {
    expect(judge).toContain('\n    name: Security suite (real Postgres)\n');
    expect(CI.match(/name: Security suite \(real Postgres\)$/gm)).toHaveLength(1);
    expect(judge).toContain('\n    needs: [changes, security-part]\n');
    // Run whatever became of the parts; only documents alone, which have no parts, leave it out.
    expect(judge).toContain("\n    if: always() && needs.changes.outputs.code != 'false'\n");
    expect(judge).toContain('PARTS: ${{ needs.security-part.result }}');
    const script = (judge.split('        run: |\n')[1] ?? '').replaceAll(/^ {10}/gm, '');
    const exit = (result: string): number | null =>
      spawnSync('bash', ['-e', '-c', script], { env: { ...process.env, PARTS: result } }).status;
    expect(exit('success')).toBe(0);
    for (const result of ['failure', 'cancelled', 'skipped', '']) expect(exit(result)).toBe(1);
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

  it('runs for what its job is made of', () => {
    const needed = [
      '.github/workflows/ci.yml',
      'pnpm-lock.yaml',
      'apps/web/src/test-clock.ts',
      'tools/load/check-harness.mjs',
      'tools/load/inside-calling-hours.mjs',
    ];
    for (const path of needed) expect(existsSync(join(root, path)), path).toBe(true);
    expect(picked(needed)).toEqual(needed);
  });

  it('moves its callers’ clock with the cookie the server reads', () => {
    const cookie = (path: string): string | undefined =>
      /\bTEST_CLOCK_COOKIE = '([^']+)'/.exec(read(path))?.[1];
    const served = cookie('apps/web/src/test-clock.ts');
    expect(served).toBeDefined();
    expect(cookie('tools/load/lib/calling-hours.js')).toBe(served);
  });

  it('does not run for the rest of the app', () => {
    expect(
      picked([
        'apps/web/src/actions/hr.ts',
        '.github/workflows/automerge.yml',
        'apps/field/pnpm-lock.yaml',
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
