import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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

// The lapse workflow keeps `checks-ok` only when a push took main into the branch, without a
// conflict, for every checks file the pull request changes: the file at the pushed commit must be
// the clean three-way merge of the file before the push, at the earlier merge base and at the later
// one. These cases run the workflow's step with `jq`, `git merge-file` and the shell's own tools;
// `gh` is a stand-in answering from the files below, so nothing reaches GitHub.

const LAPSE = readFileSync(`${root}.github/workflows/checks-ok-lapse.yml`, 'utf8');

/** The literal block (`<header> |`) that follows the line `header`, without its indentation. */
function block(text: string, header: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === `${header} |`);
  expect(start).toBeGreaterThan(0);
  const indent = (lines[start + 1] ?? '').search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && line.search(/\S/) < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

const OWN_CHECKS = block(LAPSE, 'OWN_CHECKS:');
const STEP = block(LAPSE, 'run:');

/** Where `jq` is missing (Git Bash on Windows has none), these cases run in CI only. */
const noJq = spawnSync('jq', ['--version']).status !== 0 && process.env.CI !== 'true';

const MAIN = 'main-before';
const LATER_MAIN = 'main-after';
const BUDGET = 'apps/web/js-budget.json';
const CI = '.github/workflows/ci.yml';
const PACKAGE = 'apps/web/package.json';
const SCREEN = 'apps/web/src/app/(bos)/leads/page.tsx';

/** A js-budget.json with a budget per route, as the file is laid out. */
function budget(routes: Record<string, number>): string {
  const entries = Object.entries(routes).map(
    ([route, maxKb]) => [route, { maxKb, reason: `The ${route} page.` }] as const,
  );
  return `${JSON.stringify({ description: 'Budgets.', routes: Object.fromEntries(entries) }, null, 2)}\n`;
}

/** A workflow with a lint job and a test job, and their steps. */
function workflow(lint: string[], test: string[]): string {
  const steps = (runs: string[]) => runs.map((run) => `      - run: ${run}`);
  return [
    'jobs:',
    '  lint:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    ...steps(lint),
    '  test:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    ...steps(test),
    '',
  ].join('\n');
}

const manifest = (scripts: Record<string, string>, version = '1.0.0') =>
  `${JSON.stringify({ name: 'web', version, scripts }, null, 2)}\n`;

/** GitHub's contents answer for a file, its base64 broken into lines as GitHub sends it. */
const contents = (text: string) => ({
  type: 'file',
  encoding: 'base64',
  content: (
    Buffer.from(text)
      .toString('base64')
      .match(/.{1,60}/g) ?? []
  ).join('\n'),
});

/** A file's text, `'fail'` for a failed reply, or a contents answer of its own. */
type Reply = string | Record<string, unknown>;

interface Scene {
  /** The files each comparison lists, or no comparison at all. */
  before?: string[] | null;
  after?: string[] | null;
  /** The merge bases; main did not move unless `later` is given. */
  later?: boolean;
  /** The text of each file at each commit (absent where not given), or a reply of its own. */
  files: Record<string, Partial<Record<'base' | 'theirs' | 'ours' | 'pushed', Reply>>>;
  noMergeBase?: boolean;
  /** `jq` fails where the step lists the files to judge, inside a command substitution. */
  judgingFails?: boolean;
}

const SHAS = { base: MAIN, theirs: LATER_MAIN, ours: 'before-sha', pushed: 'after-sha' } as const;

/** Runs the workflow's step on a push from `ours` to `pushed`, as GitHub would answer. */
function push(scene: Scene): { stdout: string; summary: string; status: number | null } {
  const theirs = scene.later === true ? LATER_MAIN : MAIN;
  const compare = (files: string[] | null | undefined, mergeBase: string) =>
    files === null || files === undefined
      ? ''
      : JSON.stringify({
          merge_base_commit: scene.noMergeBase === true ? null : { sha: mergeBase },
          commits: [],
          files: files.map((filename) => ({ filename, status: 'modified', patch: '@@ -1 +1 @@' })),
        });
  const replies: Record<string, unknown> = {};
  for (const [path, sides] of Object.entries(scene.files)) {
    for (const [side, reply] of Object.entries(sides)) {
      const sha =
        side === 'theirs' && scene.later !== true ? MAIN : SHAS[side as keyof typeof SHAS];
      replies[`${path}?ref=${sha}`] =
        typeof reply === 'string' && reply !== 'fail' ? contents(reply) : reply;
    }
  }
  if (scene.later !== true) {
    for (const path of Object.keys(scene.files)) {
      if (scene.files[path]?.theirs !== undefined) throw new Error('main did not move');
    }
  }
  const dir = mkdtempSync(join(tmpdir(), 'checks-ok-'));
  try {
    const summary = join(dir, 'summary');
    writeFileSync(summary, '');
    const gh = [
      'gh() {',
      '  local key reply',
      '  case "$1 $2" in',
      '    "api repos/o/r/compare/main...before-sha")',
      '      [ -n "$FAKE_BEFORE" ] || return 1; jq -r "$4" <<< "$FAKE_BEFORE" ;;',
      '    "api repos/o/r/compare/main...after-sha")',
      '      [ -n "$FAKE_AFTER" ] || return 1; jq -r "$4" <<< "$FAKE_AFTER" ;;',
      '    "api repos/o/r/contents/"*)',
      '      key=${2#repos/o/r/contents/}',
      '      reply=$(jq -c --arg k "$key" \'.[$k]\' <<< "$FAKE_FILES")',
      '      if [ "$reply" = null ]; then',
      '        echo \'{"message":"Not Found"}\'; echo "gh: Not Found (HTTP 404)" >&2; return 1',
      '      elif [ "$reply" = \'"fail"\' ]; then',
      '        echo \'{"message":"Server Error"}\'; echo "gh: Server Error (HTTP 502)" >&2; return 1',
      '      fi',
      '      echo "$reply" ;;',
      '    "pr edit") echo "gh $*" ;;',
      '    *) return 1 ;;',
      '  esac',
      '}',
      'jq() {',
      '  if [ -n "${FAKE_JUDGING_FAILS:-}" ] && [ "${2%judged}" != "$2" ]; then return 5; fi',
      '  command jq "$@"',
      '}',
    ].join('\n');
    // Only PATH from this machine, so no variable of the test run reaches the step.
    const env: Record<string, string | undefined> = {
      PATH: process.env.PATH,
      HOME: dir,
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: summary,
      GH_REPO: 'o/r',
      NUMBER: '7',
      BASE_REF: 'main',
      BEFORE: SHAS.ours,
      AFTER: SHAS.pushed,
      OWN_CHECKS,
      FAKE_BEFORE: compare(scene.before, MAIN),
      FAKE_AFTER: compare(scene.after, theirs),
      FAKE_FILES: JSON.stringify(replies),
      FAKE_JUDGING_FAILS: scene.judgingFails === true ? 'yes' : '',
    };
    const result = spawnSync('bash', ['-e', '-c', `${gh}\n${STEP}`], {
      env: env as NodeJS.ProcessEnv,
      encoding: 'utf8',
    });
    return { stdout: result.stdout, summary: readFileSync(summary, 'utf8'), status: result.status };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const REMOVED = 'gh pr edit 7 --remove-label checks-ok';

function stays(scene: Scene): void {
  const result = push(scene);
  expect(result.status).toBe(0);
  expect(result.stdout).not.toContain(REMOVED);
  expect(result.summary).toBe(
    'Pull request 7: the push only took main into the branch for the checks; checks-ok stays.\n',
  );
}

function lapses(scene: Scene, why: string): void {
  const result = push(scene);
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(REMOVED);
  expect(result.summary).toBe(
    `Pull request 7: ${why}; checks-ok taken off for the owner to read it again.\n`,
  );
}

const ROUTES = { '/admin': 200, '/catalogue': 200, '/leads': 200 };
const OWN = { ...ROUTES, '/catalogue': 250 };

describe.skipIf(noJq)('the label the owner gave', () => {
  it('stays after a re-take that brings main’s budgets for other routes', () => {
    stays({
      before: [BUDGET, SCREEN],
      after: [BUDGET, SCREEN],
      later: true,
      files: {
        [BUDGET]: {
          base: budget(ROUTES),
          ours: budget(OWN),
          theirs: budget({ ...ROUTES, '/admin': 201, '/visits': 230 }),
          pushed: budget({ ...OWN, '/admin': 201, '/visits': 230 }),
        },
      },
    });
  });

  it('lapses after a re-take where main and the pull request changed the same route', () => {
    lapses(
      {
        before: [BUDGET],
        after: [BUDGET],
        later: true,
        files: {
          [BUDGET]: {
            base: budget(ROUTES),
            ours: budget(OWN),
            theirs: budget({ ...ROUTES, '/catalogue': 240 }),
            pushed: budget({ ...ROUTES, '/catalogue': 260 }),
          },
        },
      },
      `taking main into the branch conflicts in ${BUDGET}`,
    );
  });

  it('lapses when a push moves the pull request’s lines to another route', () => {
    // The same removed and added lines, `"maxKb": 200,` and `"maxKb": 250,`, now in /leads.
    lapses(
      {
        before: [BUDGET],
        after: [BUDGET],
        files: {
          [BUDGET]: {
            base: budget(ROUTES),
            ours: budget(OWN),
            pushed: budget({ ...ROUTES, '/leads': 250 }),
          },
        },
      },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });

  it('lapses when a push moves a step to another job', () => {
    lapses(
      {
        before: [CI],
        after: [CI],
        files: {
          [CI]: {
            base: workflow(['pnpm lint'], ['pnpm test']),
            ours: workflow(['pnpm lint', 'pnpm audit'], ['pnpm test']),
            pushed: workflow(['pnpm lint'], ['pnpm test', 'pnpm audit']),
          },
        },
      },
      `the push changed ${CI} beyond taking main into the branch`,
    );
  });

  it('lapses when a push edits a checks file or reverts the pull request’s own change', () => {
    lapses(
      {
        before: [BUDGET],
        after: [BUDGET],
        files: {
          [BUDGET]: {
            base: budget(ROUTES),
            ours: budget(OWN),
            pushed: budget({ ...OWN, '/admin': 210 }),
          },
        },
      },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
    lapses(
      {
        before: [BUDGET, SCREEN],
        after: [SCREEN],
        files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: budget(ROUTES) } },
      },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });

  it('stays when the branch took a checks file main added, unchanged', () => {
    const added = workflow(['pnpm lint'], ['pnpm test']);
    stays({
      before: [BUDGET],
      after: [BUDGET],
      later: true,
      files: {
        [BUDGET]: {
          base: budget(ROUTES),
          ours: budget(OWN),
          theirs: budget(ROUTES),
          pushed: budget(OWN),
        },
        '.github/workflows/new.yml': { theirs: added, pushed: added },
      },
    });
  });

  it('judges a file the pull request adds or deletes as absent, not empty', () => {
    const own = workflow(['pnpm lint'], ['pnpm test']);
    // Added by the pull request and kept by a re-take; deleted by it and still deleted.
    stays({
      before: [CI, 'lighthouserc.json'],
      after: [CI, 'lighthouserc.json'],
      later: true,
      files: {
        [CI]: { ours: own, pushed: own },
        'lighthouserc.json': { base: '{}\n', theirs: '{}\n' },
      },
    });
    // Added by the pull request, then emptied or deleted by a push.
    lapses(
      { before: [CI], after: [CI], files: { [CI]: { ours: own, pushed: '' } } },
      `the push changed ${CI} beyond taking main into the branch`,
    );
    lapses(
      { before: [CI], after: [], files: { [CI]: { ours: own } } },
      `the push changed ${CI} beyond taking main into the branch`,
    );
    // An empty file is not an absent one: added empty, then deleted; deleted, then put back empty.
    lapses(
      { before: ['.gitleaksignore'], after: [], files: { '.gitleaksignore': { ours: '' } } },
      'the push changed .gitleaksignore beyond taking main into the branch',
    );
    lapses(
      {
        before: ['.gitleaksignore'],
        after: [],
        files: { '.gitleaksignore': { base: '', pushed: '' } },
      },
      'the push changed .gitleaksignore beyond taking main into the branch',
    );
    // Deleted by the pull request while main changed it: a conflict.
    lapses(
      {
        before: ['lighthouserc.json'],
        after: ['lighthouserc.json'],
        later: true,
        files: { 'lighthouserc.json': { base: '{}\n', theirs: '{"ci":{}}\n' } },
      },
      'taking main into the branch conflicts in lighthouserc.json',
    );
  });

  it('keeps the scripts main changed alone, and lapses on scripts changed by the push or by both', () => {
    const test = 'vitest run';
    stays({
      before: [PACKAGE],
      after: [PACKAGE],
      later: true,
      files: {
        [PACKAGE]: {
          base: manifest({ test }),
          ours: manifest({ test }, '1.1.0'),
          theirs: manifest({ lint: 'eslint .', test }),
          pushed: manifest({ lint: 'eslint .', test }, '1.1.0'),
        },
      },
    });
    lapses(
      {
        before: [PACKAGE],
        after: [PACKAGE],
        later: true,
        files: {
          [PACKAGE]: {
            base: manifest({ test }),
            ours: manifest({ test: 'vitest run --bail 1' }),
            theirs: manifest({ test: 'vitest' }),
            pushed: manifest({ test: 'vitest run --bail 1' }),
          },
        },
      },
      `the push changed the scripts test of ${PACKAGE} beyond taking main into the branch`,
    );
    lapses(
      {
        before: [PACKAGE],
        after: [PACKAGE],
        files: {
          [PACKAGE]: {
            base: manifest({ test }),
            ours: manifest({ test }),
            pushed: manifest({ e2e: 'playwright test', test }),
          },
        },
      },
      `the push changed the scripts e2e of ${PACKAGE} beyond taking main into the branch`,
    );
  });

  it('lapses when a package.json is not one JSON object', () => {
    const test = 'vitest run';
    lapses(
      {
        before: [PACKAGE],
        after: [PACKAGE],
        files: {
          [PACKAGE]: { base: manifest({ test }), ours: manifest({ test }), pushed: '{} {}' },
        },
      },
      `the scripts of ${PACKAGE} could not be read`,
    );
  });

  it('lapses when a file cannot be read whole, or a commit cannot be compared', () => {
    const own = { base: budget(ROUTES), ours: budget(OWN), pushed: budget(OWN) };
    lapses(
      { before: [BUDGET], after: [BUDGET], files: { [BUDGET]: { ...own, base: 'fail' } } },
      `${BUDGET} could not be read whole at ${MAIN}`,
    );
    lapses(
      {
        before: [BUDGET],
        after: [BUDGET],
        files: { [BUDGET]: { ...own, pushed: { type: 'file', encoding: 'none', content: '' } } },
      },
      `${BUDGET} could not be read whole at after-sha`,
    );
    lapses(
      { before: null, after: [BUDGET], files: {} },
      'the commit before the push could not be compared with main',
    );
    lapses(
      { before: [BUDGET], after: [BUDGET], noMergeBase: true, files: {} },
      "the pull request's own changes could not be found",
    );
    lapses(
      { before: [BUDGET], after: Array.from({ length: 300 }, (_, i) => `src/f${i}.ts`), files: {} },
      'the pull request changes more files than GitHub lists',
    );
  });

  it('lapses once, with one summary line, when a command fails inside a substitution', () => {
    const result = push({
      before: [BUDGET],
      after: [BUDGET],
      judgingFails: true,
      files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: budget(OWN) } },
    });
    expect(result.stdout.split(REMOVED)).toHaveLength(2);
    expect(result.summary).toBe(
      'Pull request 7: the push could not be judged; checks-ok taken off for the owner to read it again.\n',
    );
    expect(result.status).toBe(0);
  });

  it('puts each path into the address part by part, %-encoded', () => {
    const result = spawnSync('jq', ['-rs', `${OWN_CHECKS} judged`], {
      input: [
        {
          merge_base: MAIN,
          files: [{ filename: '.github/workflows/a b#c.yml' }, { filename: 'README.md' }],
        },
        {
          merge_base: MAIN,
          files: [{ filename: 'pkg/package.json', previous_filename: 'old/package.json' }],
        },
      ]
        .map((part) => JSON.stringify(part))
        .join('\n'),
      encoding: 'utf8',
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toBe(
      'checks\t.github/workflows/a%20b%23c.yml\nscripts\told/package.json\nscripts\tpkg/package.json\n',
    );
  });
});
