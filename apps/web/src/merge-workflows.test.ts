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
});

// The lapse workflow takes `checks-ok` off only when a push changes the pull request's own changes
// to the checks: its diff from the merge base with main, before the push and after it. Taking main
// into the branch moves the merge base and the context around the pull request's lines, not the
// lines themselves, so the label the owner gave stays. These cases run the workflow's jq rule and
// its shell step with `jq` itself; `gh` is a stand-in, so nothing reaches GitHub.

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

interface Changed {
  filename: string;
  previous_filename?: string;
  status?: string;
  patch?: string;
}
interface Own {
  merge_base: string | null;
  files: Changed[];
}
type Scripts = Record<
  string,
  { before: { base: string; head: string }; after: { base: string; head: string } }
>;

/** What the rule prints: why the label lapses, or nothing when it stays. */
function judge(before: Own, after: Own, scripts: Scripts = {}): string {
  const result = spawnSync('jq', ['-rs', OWN_CHECKS], {
    input: [before, after, scripts].map((part) => JSON.stringify(part)).join('\n'),
    encoding: 'utf8',
  });
  expect(result.stderr).toBe('');
  expect(result.status).toBe(0);
  return result.stdout.trim();
}

const BUDGET = 'apps/web/js-budget.json';
const CI = '.github/workflows/ci.yml';

/** A js-budget.json patch: the pull request's own lines inside the context of the main it is on. */
function budgetPatch(at: number, context: string, own: string[]): Changed {
  return {
    filename: BUDGET,
    status: 'modified',
    patch: [
      `@@ -${at},8 +${at},8 @@`,
      `       "reason": "${context}"`,
      '     },',
      '     "/price-master": {',
      ...own,
      '       "reason": "Staff screen."',
      '     },',
    ].join('\n'),
  };
}

const RAISED = '+      "maxKb": 251,';
const RAISE = ['-      "maxKb": 250,', RAISED];
const SCREEN = {
  filename: 'apps/web/src/app/(bos)/leads/page.tsx',
  status: 'modified',
  patch: '@@ -1 +1 @@\n-a\n+b',
};
const own = (merge_base: string | null, ...files: Changed[]): Own => ({ merge_base, files });
const MAIN = 'a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e';
const LATER_MAIN = 'b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3e4f';

describe.skipIf(noJq)('the label the owner gave', () => {
  it('stays when a re-take only moves the context of the pull request’s own lines', () => {
    expect(
      judge(
        own(MAIN, budgetPatch(134, 'The walk-in form.', RAISE), SCREEN),
        own(LATER_MAIN, budgetPatch(141, 'The walk-in form, and main’s new line.', RAISE), {
          ...SCREEN,
          patch: '@@ -3 +3 @@\n-a\n+c',
        }),
      ),
    ).toBe('');
  });

  it('lapses when a push adds a line to a checks file', () => {
    expect(
      judge(
        own(MAIN, budgetPatch(134, 'x', RAISE)),
        own(MAIN, budgetPatch(134, 'x', [...RAISE, '+      "extra": true,'])),
      ),
    ).toBe(`the push changed the pull request's own changes to ${BUDGET}`);
  });

  it('lapses when a push removes a line from a checks file’s changes', () => {
    expect(
      judge(own(MAIN, budgetPatch(134, 'x', RAISE)), own(MAIN, budgetPatch(134, 'x', [RAISED]))),
    ).toBe(`the push changed the pull request's own changes to ${BUDGET}`);
  });

  it('lapses when a push repeats or reorders the same lines', () => {
    const before = own(MAIN, budgetPatch(134, 'x', ['+a', '+b']));
    expect(judge(before, own(MAIN, budgetPatch(134, 'x', ['+a', '+b', '+b'])))).not.toBe('');
    expect(judge(before, own(MAIN, budgetPatch(134, 'x', ['+b', '+a'])))).not.toBe('');
  });

  it('lapses when a checks file joins or leaves the pull request’s changes', () => {
    const workflow = { filename: CI, status: 'modified', patch: '@@ -1 +1 @@\n-a\n+b' };
    const budget = budgetPatch(134, 'x', RAISE);
    expect(judge(own(MAIN, budget), own(MAIN, budget, workflow))).toBe(
      `the push changed which checks files the pull request changes: ${CI}`,
    );
    expect(judge(own(MAIN, budget, workflow), own(LATER_MAIN, budget))).toBe(
      `the push changed which checks files the pull request changes: ${CI}`,
    );
    const away = { filename: 'docs/ci.yml', previous_filename: CI, status: 'renamed', patch: '' };
    expect(judge(own(MAIN, budget), own(MAIN, budget, away))).toBe(
      'the push changed which checks files the pull request changes: docs/ci.yml',
    );
  });

  it('lapses when a checks file has no patch, or a comparison is too long or has no merge base', () => {
    const budget = budgetPatch(134, 'x', RAISE);
    const noPatch = { filename: BUDGET, status: 'modified' };
    expect(judge(own(MAIN, budget), own(MAIN, noPatch))).toBe(
      `GitHub gives no patch to compare for ${BUDGET}`,
    );
    const many = Array.from({ length: 300 }, (_, i) => ({
      filename: `src/f${i}.ts`,
      status: 'added',
      patch: '+x',
    }));
    expect(judge(own(MAIN, budget), own(MAIN, budget, ...many.slice(1)))).toBe(
      'the pull request changes more files than GitHub lists',
    );
    expect(judge(own(MAIN, budget), own(null, budget))).toBe(
      "the pull request's own changes could not be found",
    );
  });

  it('lapses when the pull request’s own change to a package.json’s scripts changes', () => {
    const budget = own(MAIN, budgetPatch(134, 'x', RAISE));
    const same = '{"test":"vitest run"}';
    const added = '{"test":"vitest run","e2e":"playwright test"}';
    const path = 'apps/web/package.json';
    expect(
      judge(budget, budget, {
        [path]: { before: { base: same, head: same }, after: { base: same, head: added } },
      }),
    ).toBe(`the push changed the pull request's own changes to the scripts of ${path}`);
    // A key moved within `scripts` counts as a change to them, as the text compares.
    expect(
      judge(budget, budget, {
        [path]: {
          before: { base: same, head: same },
          after: { base: same, head: '{"lint":"x","test":"vitest run"}' },
        },
      }),
    ).not.toBe('');
    // Main changed the scripts and the pull request did not: its own changes are none, before and after.
    expect(
      judge(budget, budget, {
        [path]: { before: { base: same, head: same }, after: { base: added, head: added } },
      }),
    ).toBe('');
  });
});

/** Runs the workflow's step with `gh` standing in for GitHub, and real `jq`. */
function step(fake: { before: unknown; after: unknown; contents?: Record<string, unknown> }): {
  status: number | null;
  stdout: string;
  summary: string;
} {
  const dir = mkdtempSync(join(tmpdir(), 'checks-ok-'));
  try {
    const summary = join(dir, 'summary');
    writeFileSync(summary, '');
    const contents = Object.fromEntries(
      Object.entries(fake.contents ?? {}).map(([key, value]) => [
        key,
        { content: Buffer.from(JSON.stringify(value)).toString('base64') },
      ]),
    );
    const gh = [
      'gh() {',
      '  local json',
      '  case "$1 $2" in',
      '    "api repos/o/r/compare/main...before-sha") json=$FAKE_BEFORE ;;',
      '    "api repos/o/r/compare/main...after-sha") json=$FAKE_AFTER ;;',
      '    "api repos/o/r/contents/"*)',
      '      json=$(jq -ce --arg k "${2#repos/o/r/contents/}" \'.[$k]\' <<< "$FAKE_CONTENTS") || return 1 ;;',
      '    "pr edit") echo "gh $*"; return 0 ;;',
      '    *) return 1 ;;',
      '  esac',
      '  [ "$json" != "" ] || return 1',
      '  jq -r "$4" <<< "$json"',
      '}',
    ].join('\n');
    // Only PATH from this machine, so no variable of the test run reaches the step.
    const env: Record<string, string | undefined> = {
      PATH: process.env.PATH,
      GITHUB_STEP_SUMMARY: summary,
      GH_REPO: 'o/r',
      NUMBER: '7',
      BASE_REF: 'main',
      BEFORE: 'before-sha',
      AFTER: 'after-sha',
      OWN_CHECKS,
      FAKE_BEFORE: fake.before === undefined ? '' : JSON.stringify(fake.before),
      FAKE_AFTER: fake.after === undefined ? '' : JSON.stringify(fake.after),
      FAKE_CONTENTS: JSON.stringify(contents),
    };
    const result = spawnSync('bash', ['-e', '-c', `${gh}\n${STEP}`], {
      env: env as NodeJS.ProcessEnv,
      encoding: 'utf8',
    });
    return { status: result.status, stdout: result.stdout, summary: readFileSync(summary, 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** GitHub's three-dot comparison, as much of it as the step reads. */
const compare = (merge_base: string, ...files: Changed[]) => ({
  merge_base_commit: { sha: merge_base },
  commits: [],
  files,
});
const PACKAGE = {
  filename: 'apps/web/package.json',
  status: 'modified',
  patch: '@@ -1 +1 @@\n-a\n+b',
};

describe.skipIf(noJq)('the lapse workflow’s step', () => {
  it('keeps the label after a re-take that only brings main’s own js-budget lines', () => {
    const contents = {
      [`apps/web/package.json?ref=${MAIN}`]: { scripts: { test: 'vitest run' } },
      'apps/web/package.json?ref=before-sha': { scripts: { test: 'vitest run' }, version: '1' },
      [`apps/web/package.json?ref=${LATER_MAIN}`]: { scripts: { test: 'vitest run', lint: 'x' } },
      'apps/web/package.json?ref=after-sha': {
        scripts: { test: 'vitest run', lint: 'x' },
        version: '1',
      },
    };
    const result = step({
      before: compare(MAIN, budgetPatch(134, 'x', RAISE), PACKAGE),
      after: compare(LATER_MAIN, budgetPatch(150, 'main’s raise above', RAISE), PACKAGE),
      contents,
    });
    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain('gh pr edit');
    expect(result.summary).toBe(
      "Pull request 7: the push left the pull request's own changes to the checks as they were; checks-ok stays.\n",
    );
  });

  it('takes the label off after a push that changes the scripts', () => {
    const result = step({
      before: compare(MAIN, budgetPatch(134, 'x', RAISE), PACKAGE),
      after: compare(MAIN, budgetPatch(134, 'x', RAISE), PACKAGE),
      contents: {
        [`apps/web/package.json?ref=${MAIN}`]: { scripts: { test: 'vitest run' } },
        'apps/web/package.json?ref=before-sha': { scripts: { test: 'vitest run' } },
        'apps/web/package.json?ref=after-sha': {
          scripts: { test: 'vitest run', e2e: 'playwright test' },
        },
      },
    });
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('gh pr edit 7 --remove-label checks-ok');
    expect(result.summary).toContain('the scripts of apps/web/package.json; checks-ok taken off');
  });

  it('takes the label off when a commit cannot be compared', () => {
    const result = step({ before: undefined, after: compare(MAIN, budgetPatch(134, 'x', RAISE)) });
    expect(result.stdout).toContain('gh pr edit 7 --remove-label checks-ok');
    expect(result.summary).toContain('the commit before the push could not be compared with main');
  });
});
