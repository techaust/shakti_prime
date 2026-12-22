import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The files that define the checks (owner, 13-10-2026): the merge workflow waits for the owner's
// `checks-ok` label when a pull request changes one, and judges everything pushed after the label.
// These cases run the definitions of the workflow file itself; nothing reaches GitHub.

const root = fileURLToPath(new URL('../../../', import.meta.url));
const AUTOMERGE = readFileSync(`${root}.github/workflows/automerge.yml`, 'utf8');

/** Every workflow and action file of the repository. */
const WORKFLOWS = readdirSync(`${root}.github`, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({ name, text: readFileSync(`${root}.github/${name}`, 'utf8') }));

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

const CHECKS_PATH = block(AUTOMERGE, 'CHECKS_PATH:');
const RULE_LINES = CHECKS_PATH.trim()
  .split('\n')
  .map((line) => line.trim());

describe('the checks that wait for the owner', () => {
  it('are named once, for the merge rule and for judging a push after the label', () => {
    const copies = WORKFLOWS.flatMap(({ text }) => text.match(/def checks_path:/g) ?? []);
    expect(copies).toHaveLength(1);
    expect(AUTOMERGE).toContain('"$CHECKS_PATH input as \\$files | $MERGE_RULE"');
    expect(AUTOMERGE).toContain('"${CHECKS_PATH} ${OWN_CHECKS} judged"');
  });

  it('name the files of the owner’s decision', () => {
    const rule = RULE_LINES.join(' ');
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
    const waits = checksRule(RULE_LINES);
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

describe('the workflows', () => {
  it('never run on an event that hands a workflow’s secrets to a pull request’s change', () => {
    expect(WORKFLOWS.length).toBeGreaterThan(5);
    // GitHub refuses it on public repositories, which left the label unguarded from 03-12-2026.
    expect(WORKFLOWS.filter(({ text }) => text.includes('pull_request_target'))).toEqual([]);
  });

  it('merge with no permission beyond contents, pull requests and actions', () => {
    const header = AUTOMERGE.slice(0, AUTOMERGE.indexOf('    steps:\n'));
    expect(header).toContain('\npermissions: {}\n');
    expect(header.match(/^ +[a-z-]+: (?:read|write)$/gm)).toEqual([
      '      contents: write',
      '      pull-requests: write',
      '      actions: write',
    ]);
  });

  it('start a look every 30 minutes, and never from a file on a pull request’s branch', () => {
    const triggers = AUTOMERGE.slice(
      AUTOMERGE.indexOf('\non:\n'),
      AUTOMERGE.indexOf('\npermissions:'),
    );
    expect(triggers.match(/^ {2}[a-z_]+:$/gm)).toEqual([
      '  workflow_run:',
      '  schedule:',
      '  workflow_dispatch:',
    ]);
    expect(triggers).toContain("- cron: '7,37 * * * *'");
  });

  it('take no value into the merge step but through its environment', () => {
    expect(block(AUTOMERGE, 'run:')).not.toContain('${{');
    expect(block(AUTOMERGE, 'PUSH_JUDGE:')).not.toContain('${{');
  });
});

// The approval stands after a push only when that push took main into the branch, without a
// conflict, for every checks file the pull request changes: the file at the pushed commit must be
// the clean three-way merge of the file before the push, at the earlier merge base and at the later
// one. These cases run the workflow's PUSH_JUDGE with `jq`, `git merge-file` and the shell's own
// tools; `gh` is a stand-in answering from the replies below, so nothing reaches GitHub.

const MERGE_RULE = block(AUTOMERGE, 'MERGE_RULE:');
const EVAL_PATHS = block(AUTOMERGE, 'EVAL_PATHS:');
const APPROVED_COMMIT = block(AUTOMERGE, 'APPROVED_COMMIT:');
const OWN_CHECKS = block(AUTOMERGE, 'OWN_CHECKS:');
const PUSH_JUDGE = block(AUTOMERGE, 'PUSH_JUDGE:');
const STEP = block(AUTOMERGE, 'run:');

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

/**
 * A stand-in for `gh`: a read answers from FAKE_REPLIES by its address (`pr view <number>` for the
 * pull request, `-f` fields added to the address) through its own `--jq`, `"fail"` as a failed
 * reply, an address it does not know as 404 and `{ turns }` as one reply after another, the last one
 * again and again. Each read is written to FAKE_READS. Anything that changes GitHub is only written
 * to FAKE_CALLS, and fails when it starts with FAKE_REFUSES.
 */
const FAKE_GH = `
gh() {
  local key='' filter=. method=GET fields='' reply turn call="gh $*"
  case "$1 $2" in
    "pr view") key="pr view $3"; shift 3 ;;
    "api "*) shift ;;
    *) method=OTHER; set -- ;;
  esac
  while [ $# -gt 0 ]; do
    case "$1" in
      --paginate) ;;
      --json) shift ;;
      --jq) filter=$2; shift ;;
      -X) method=$2; shift ;;
      -f) fields="$fields&$2"; shift ;;
      *) key=$1 ;;
    esac
    shift
  done
  if [ "$method" != GET ]; then
    echo "$call" >> "$FAKE_CALLS"
    if [ -n "\${FAKE_REFUSES:-}" ] && [ "\${call#"$FAKE_REFUSES"}" != "$call" ]; then return 1; fi
    return 0
  fi
  if [ -n "$fields" ]; then key="$key?\${fields#&}"; fi
  key=\${key#repos/o/r/}
  turn=$(grep -c -x -F -- "$key" "$FAKE_READS")
  echo "$key" >> "$FAKE_READS"
  reply=$(command jq -c --arg k "$key" --argjson turn "$turn" \\
    '.[$k] | if type == "object" and has("turns") then .turns[$turn] // .turns[-1] else . end' \\
    "$FAKE_REPLIES")
  if [ "$reply" = null ]; then
    echo '{"message":"Not Found"}'; echo "gh: Not Found (HTTP 404)" >&2; return 1
  elif [ "$reply" = '"fail"' ]; then
    echo '{"message":"Server Error"}'; echo "gh: Server Error (HTTP 502)" >&2; return 1
  fi
  command jq -r "$filter" <<< "$reply"
}
jq() {
  if [ -n "\${FAKE_JUDGING_FAILS:-}" ] && [ "\${2%judged}" != "$2" ]; then return 5; fi
  command jq "$@"
}
sleep() { :; }
export -f gh jq sleep
`;

type Replies = Record<string, unknown>;

/** GitHub's answers about a scene's files: the two comparisons and each file at each commit. */
function repliesFor(scene: Scene): Replies {
  const replies: Replies = {};
  const compare = (sha: string, files: string[] | null | undefined, mergeBase: string) => {
    if (files === null || files === undefined) return;
    replies[`compare/main...${sha}`] = {
      merge_base_commit: scene.noMergeBase === true ? null : { sha: mergeBase },
      behind_by: 0,
      commits: [],
      files: files.map((filename) => ({ filename, status: 'modified', patch: '@@ -1 +1 @@' })),
    };
  };
  compare(SHAS.ours, scene.before, MAIN);
  compare(SHAS.pushed, scene.after, scene.later === true ? LATER_MAIN : MAIN);
  for (const [path, sides] of Object.entries(scene.files)) {
    if (scene.later !== true && sides.theirs !== undefined) throw new Error('main did not move');
    for (const [side, reply] of Object.entries(sides)) {
      replies[`contents/${path}?ref=${SHAS[side as keyof typeof SHAS]}`] =
        typeof reply === 'string' && reply !== 'fail' ? contents(reply) : reply;
    }
  }
  return replies;
}

interface Ran {
  stdout: string;
  summary: string;
  calls: string[];
  /** The addresses it read. */
  reads: string[];
  status: number | null;
  /** What the run left in its folder beside its own files. */
  left: string[];
}

/** Runs a script of the workflow in an empty folder, with `gh` answering from `replies`. */
function run(script: string, replies: Replies, more: Record<string, string>): Ran {
  const dir = mkdtempSync(join(tmpdir(), 'checks-ok-'));
  try {
    const summary = join(dir, 'summary');
    const calls = join(dir, 'calls');
    const reads = join(dir, 'reads');
    const answers = join(dir, 'answers');
    for (const file of [summary, calls, reads]) writeFileSync(file, '');
    writeFileSync(answers, JSON.stringify(replies));
    // Only PATH from this machine, so no variable of the test run reaches the script.
    const env: Record<string, string | undefined> = {
      PATH: process.env.PATH,
      HOME: dir,
      RUNNER_TEMP: dir,
      GITHUB_STEP_SUMMARY: summary,
      GH_REPO: 'o/r',
      CHECKS_PATH,
      MERGE_RULE,
      EVAL_PATHS,
      APPROVED_COMMIT,
      OWN_CHECKS,
      PUSH_JUDGE,
      FAKE_REPLIES: answers,
      FAKE_READS: reads,
      FAKE_CALLS: calls,
      ...more,
    };
    const result = spawnSync('bash', ['-e', '-c', `${FAKE_GH}\n${script}`], {
      cwd: dir,
      env: env as NodeJS.ProcessEnv,
      encoding: 'utf8',
    });
    return {
      stdout: result.stdout,
      summary: readFileSync(summary, 'utf8'),
      calls: readFileSync(calls, 'utf8').split('\n').filter(Boolean),
      reads: readFileSync(reads, 'utf8').split('\n').filter(Boolean),
      status: result.status,
      left: readdirSync(dir).filter(
        (name) => !['summary', 'calls', 'reads', 'answers', 'checks-ok'].includes(name),
      ),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Judges a push from `ours` to `pushed`, as the workflow judges what came after the label. */
function push(scene: Scene): Ran {
  return run(PUSH_JUDGE, repliesFor(scene), {
    BASE_REF: 'main',
    BEFORE: SHAS.ours,
    AFTER: SHAS.pushed,
    FAKE_JUDGING_FAILS: scene.judgingFails === true ? 'yes' : '',
  });
}

function stays(scene: Scene): void {
  const result = push(scene);
  expect(result.stdout).toBe('stands\n');
  expect(result.status).toBe(0);
}

function lapses(scene: Scene, why: string): void {
  const result = push(scene);
  expect(result.stdout).toBe(`${why}\n`);
  expect(result.status).toBe(0);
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

  it('lapses once, with one line, when a command fails inside a substitution', () => {
    const result = push({
      before: [BUDGET],
      after: [BUDGET],
      judgingFails: true,
      files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: budget(OWN) } },
    });
    expect(result.stdout).toBe('the push could not be judged\n');
    expect(result.status).toBe(0);
  });

  it('puts each path into the address part by part, %-encoded', () => {
    const result = spawnSync('jq', ['-rs', `${CHECKS_PATH} ${OWN_CHECKS} judged`], {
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

// The commit the owner approved is the head when the label was last added, read from GitHub's own
// records: the label's events, and the pushes to the branch with the time GitHub received each.

interface Push {
  activity_type: string;
  before: string;
  after: string;
  timestamp: string;
}
interface IssueEvent {
  id: number;
  event: string;
  label: { name: string } | null;
  created_at: string;
}

const NO_COMMIT = '0'.repeat(40);
/** A time on the day, `hh:mm:ss`, as GitHub writes it. */
const at = (time: string) => `2026-12-22T${time}Z`;

const pushed = (time: string, before: string, after: string, type = 'push'): Push => ({
  activity_type: type,
  before,
  after,
  timestamp: at(time),
});
const made = (time: string, after: string) => pushed(time, NO_COMMIT, after, 'branch_creation');
let eventId = 0;
const event = (time: string, name: string, label: string | null = 'checks-ok'): IssueEvent => ({
  id: (eventId += 1),
  event: name,
  label: label === null ? null : { name: label },
  created_at: at(time),
});

/** What APPROVED_COMMIT answers, the pushes given oldest first. */
function approvedCommit(events: IssueEvent[], pushes: Push[], tested: string): string {
  const read = events.map((one) => ({ ...one, label: one.label?.name ?? null }));
  const result = spawnSync('jq', ['-rs', '--arg', 'tested', tested, APPROVED_COMMIT], {
    input: `${JSON.stringify(read)}\n${JSON.stringify([...pushes].reverse())}\n`,
    encoding: 'utf8',
  });
  expect(result.stderr).toBe('');
  return result.stdout.trimEnd();
}

const DOUBT = {
  noLabel: 'lapse\tGitHub has no record of when checks-ok was added',
  noHead: 'lapse\tGitHub has no record of the commit checks-ok was added to',
  close: 'lapse\ta push reached the branch in the minute before checks-ok was added',
  forced: 'lapse\tthe branch was force-pushed, deleted or made again after checks-ok was added',
  base: 'lapse\tthe pull request was given another base after checks-ok was added',
  broken: "lapse\tGitHub's records of the pushes do not lead to the tested commit",
};

describe.skipIf(noJq)('the commit the owner approved', () => {
  const branch = [made('09:00:00', 'a'), pushed('09:30:00', 'a', 'b')];
  const label = event('10:00:00', 'labeled');

  it('is the head when the label was added, whatever was pushed since', () => {
    expect(approvedCommit([label], branch, 'b')).toBe('approved\tb');
    const since = [...branch, pushed('10:00:20', 'b', 'c'), pushed('11:00:00', 'c', 'd')];
    expect(approvedCommit([label], since, 'd')).toBe('approved\tb');
    const merged = [...branch, pushed('10:30:00', 'b', 'c', 'pr_merge')];
    expect(approvedCommit([label], merged, 'c')).toBe('approved\tb');
  });

  it('counts from the last time the label was added, and not once it was taken off', () => {
    const later = [...branch, pushed('10:30:00', 'b', 'c')];
    const off = event('10:40:00', 'unlabeled');
    const again = event('10:45:00', 'labeled');
    expect(approvedCommit([label, off, again], later, 'c')).toBe('approved\tc');
    // GitHub's order does not matter.
    expect(approvedCommit([again, off, label], later, 'c')).toBe('approved\tc');
    expect(approvedCommit([label, off], later, 'c')).toBe(DOUBT.noLabel);
    // In the same second, the later record decides.
    const offThen = event('10:45:00', 'unlabeled');
    expect(approvedCommit([label, off, again, offThen], later, 'c')).toBe(DOUBT.noLabel);
  });

  it('is not known without a record of this label', () => {
    expect(approvedCommit([], branch, 'b')).toBe(DOUBT.noLabel);
    expect(approvedCommit([event('10:00:00', 'labeled', 'hold')], branch, 'b')).toBe(DOUBT.noLabel);
  });

  it('is not known when the label came before the head’s own record, or with it', () => {
    expect(approvedCommit([label], [], 'b')).toBe(DOUBT.noHead);
    // The branch's first record is after the label, or within its minute.
    expect(approvedCommit([label], [pushed('10:02:00', 'a', 'b')], 'b')).toBe(DOUBT.noHead);
    expect(approvedCommit([label], [made('09:59:58', 'b')], 'b')).toBe(DOUBT.close);
    // GitHub's records do not hold the tested head yet.
    expect(approvedCommit([label], branch, 'c')).toBe(DOUBT.broken);
  });

  it('is not known when a push came within the minute before the label or in its second', () => {
    for (const time of ['09:59:01', '09:59:59', '10:00:00']) {
      const close = [...branch, pushed(time, 'b', 'c')];
      expect({ time, answer: approvedCommit([label], close, 'c') }).toEqual({
        time,
        answer: DOUBT.close,
      });
    }
    expect(approvedCommit([label], [...branch, pushed('09:59:00', 'b', 'c')], 'c')).toBe(
      'approved\tc',
    );
    // Two pushes close together, one on each side of the label.
    const race = [...branch, pushed('09:59:59', 'b', 'c'), pushed('10:00:01', 'c', 'd')];
    expect(approvedCommit([label], race, 'd')).toBe(DOUBT.close);
  });

  it('is not known after a force push, or a branch deleted or made again, since the label', () => {
    const forced = [...branch, pushed('10:30:00', 'b', 'c', 'force_push')];
    expect(approvedCommit([label], forced, 'c')).toBe(DOUBT.forced);
    // Forced back to the commit the owner read, too: the records alone decide.
    const back = [...forced, pushed('10:31:00', 'c', 'b', 'force_push')];
    expect(approvedCommit([label], back, 'b')).toBe(DOUBT.forced);
    const again = [
      ...branch,
      pushed('10:30:00', 'b', NO_COMMIT, 'branch_deletion'),
      made('10:31:00', 'b'),
    ];
    expect(approvedCommit([label], again, 'b')).toBe(DOUBT.forced);
    // A kind of record this rule does not know.
    expect(approvedCommit([label], [...branch, pushed('10:30:00', 'b', 'c', 'new')], 'c')).toBe(
      DOUBT.forced,
    );
    // Before the label a force push leaves no doubt: the owner read what it left.
    const before = [...branch, pushed('09:40:00', 'b', 'c', 'force_push')];
    expect(approvedCommit([label], before, 'c')).toBe('approved\tc');
  });

  it('is not known when the pushes do not follow from one another', () => {
    const gap = [...branch, pushed('10:30:00', 'x', 'c')];
    expect(approvedCommit([label], gap, 'c')).toBe(DOUBT.broken);
    const deleted = [...branch, pushed('09:40:00', 'b', NO_COMMIT, 'branch_deletion')];
    expect(approvedCommit([label], deleted, NO_COMMIT)).toBe(DOUBT.noHead);
  });

  it('is not known when the pull request was given another base since the label', () => {
    for (const name of ['base_ref_changed', 'automatic_base_change_succeeded']) {
      const moved = event('10:30:00', name, null);
      expect(approvedCommit([label, moved], branch, 'b')).toBe(DOUBT.base);
    }
    const before = event('09:40:00', 'base_ref_changed', null);
    expect(approvedCommit([before, label], branch, 'b')).toBe('approved\tb');
  });
});

// The whole step on one pull request, as a look by hand runs it.

const BRANCH = 'fix/x';
const LABELLED = [event('10:00:00', 'labeled')];
/** The head was `ours` when the label was added; `pushed` came after it. */
const PUSHED_SINCE = [made('09:00:00', SHAS.ours), pushed('10:30:00', SHAS.ours, SHAS.pushed)];
const REMOVED = 'gh pr edit 7 --remove-label checks-ok';
const MERGED = [
  `gh pr merge 7 --merge --match-head-commit ${SHAS.pushed}`,
  `gh api -X DELETE repos/o/r/git/refs/heads/${BRANCH}`,
  'gh workflow run ci.yml --ref main',
];

interface Look {
  /** What the pull request changes, and what each file is at each commit. */
  scene: Scene;
  events?: IssueEvent[] | 'fail';
  pushes?: Push[] | 'fail';
  labels?: string[];
  branch?: string;
  behind?: number;
  /** GitHub cut the list of a commit's files short. */
  cut?: boolean;
  /** How the tested commit's CI run ended. */
  ci?: 'success' | 'failure';
  /** The pull request at each time it is read, where it changes during the look. */
  turns?: { headRefOid?: string; state?: string }[];
  /** Replies of its own, over those of the scene. */
  more?: Replies;
  refuses?: string;
}

/** The files of a commit as GitHub lists them, a file's text in place of its id. */
function tree(files: Record<string, unknown>, truncated = false) {
  const blobs = Object.entries({ ...files, 'README.md': 'same' }).flatMap(([path, text]) =>
    text === undefined ? [] : [{ path, mode: '100644', type: 'blob', sha: JSON.stringify(text) }],
  );
  return { truncated, tree: [{ path: 'apps', mode: '040000', type: 'tree', sha: 'x' }, ...blobs] };
}

function look(options: Look): Ran {
  const { scene, events = LABELLED, pushes = PUSHED_SINCE, branch = BRANCH } = options;
  const later = scene.later === true;
  const replies = repliesFor(scene);
  const compared = replies[`compare/main...${SHAS.pushed}`];
  if (typeof compared === 'object')
    Object.assign(compared ?? {}, { behind_by: options.behind ?? 0 });
  // The two commits' files: those of the scene, and any other the pull request changes.
  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  for (const path of scene.after ?? []) {
    const sides = scene.files[path];
    from[path] = sides === undefined ? 'main' : later ? sides.theirs : sides.base;
    to[path] = sides === undefined ? 'changed' : sides.pushed;
  }
  const pr = {
    number: 7,
    state: 'OPEN',
    isDraft: false,
    baseRefName: 'main',
    isCrossRepository: false,
    labels: (options.labels ?? ['checks-ok']).map((name) => ({ name })),
    headRefOid: SHAS.pushed,
    headRefName: branch,
    author: { login: 'techaust' },
    title: 'fix: x',
  };
  return run(
    STEP,
    {
      ...replies,
      'git/ref/heads/main': { object: { sha: 'main' } },
      'pr view 7': { turns: (options.turns ?? [{}]).map((turn) => ({ ...pr, ...turn })) },
      [`git/trees/${later ? LATER_MAIN : MAIN}?recursive=1`]: tree(from),
      [`git/trees/${SHAS.pushed}?recursive=1`]: tree(to, options.cut),
      [`actions/workflows/ci.yml/runs?head_sha=${SHAS.pushed}&per_page=20`]: {
        workflow_runs: [
          { event: 'pull_request', status: 'completed', conclusion: options.ci ?? 'success' },
        ],
      },
      [`actions/workflows/agent-evals.yml/runs?head_sha=${SHAS.pushed}&per_page=20`]: {
        workflow_runs: [],
      },
      'issues/7/events?per_page=100': events,
      [`activity?ref=refs/heads/${branch}&per_page=100`]:
        pushes === 'fail' ? pushes : [...pushes].reverse(),
      ...options.more,
    },
    { ONE_PULL_REQUEST: '7', FAKE_REFUSES: options.refuses ?? '' },
  );
}

/** A pull request that raises a budget, and what a push left of it. */
const raised = (after: Reply): Scene => ({
  before: [BUDGET],
  after: [BUDGET],
  files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: after } },
});
const KEPT = raised(budget(OWN));
const CHANGED = raised(budget({ ...OWN, '/leads': 900 }));

function refuses(options: Look, why: string): void {
  const result = look(options);
  expect(result.calls).toEqual([REMOVED]);
  expect(result.summary).toBe(
    `Pull request 7 on ${options.branch ?? BRANCH} at ${SHAS.pushed}: skip: ${why}; checks-ok taken off for the owner to read it again.\n`,
  );
  expect(result.status).toBe(0);
}

describe.skipIf(noJq)('a look at a pull request that changes the checks', () => {
  it('waits for the label', () => {
    const result = look({ scene: KEPT, labels: [], events: [] });
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain("waits for the owner's checks-ok label");
  });

  it('merges the commit the owner read, with nothing pushed since', () => {
    const result = look({ scene: CHANGED, pushes: [made('09:00:00', SHAS.pushed)] });
    expect(result.calls).toEqual(MERGED);
    expect(result.status).toBe(0);
  });

  it('merges when the pushes since only took main into the branch for the checks', () => {
    const result = look({
      scene: {
        before: [BUDGET, SCREEN],
        after: [BUDGET, SCREEN],
        later: true,
        files: {
          [BUDGET]: {
            base: budget(ROUTES),
            ours: budget(OWN),
            theirs: budget({ ...ROUTES, '/admin': 201 }),
            pushed: budget({ ...OWN, '/admin': 201 }),
          },
        },
      },
    });
    expect(result.calls).toEqual(MERGED);
  });

  it('takes the label off when a push after it changed the checks, and merges nothing', () => {
    refuses({ scene: CHANGED }, `the push changed ${BUDGET} beyond taking main into the branch`);
    // The first checks file the pull request changes came after the label.
    const jobs = workflow(['pnpm lint'], ['pnpm test']);
    refuses(
      {
        scene: {
          before: [SCREEN],
          after: [SCREEN, CI],
          files: { [CI]: { base: jobs, ours: jobs, pushed: workflow(['pnpm lint'], []) } },
        },
      },
      `the push changed ${CI} beyond taking main into the branch`,
    );
  });

  it('takes the label off when a push raced it', () => {
    refuses(
      {
        scene: KEPT,
        pushes: [made('09:00:00', SHAS.ours), pushed('09:59:50', SHAS.ours, SHAS.pushed)],
      },
      'a push reached the branch in the minute before checks-ok was added',
    );
  });

  it('takes the label off when a record cannot be read', () => {
    refuses({ scene: KEPT, events: 'fail' }, "GitHub's record of checks-ok could not be read");
    refuses({ scene: KEPT, pushes: 'fail' }, "GitHub's records of the pushes could not be read");
    const undated = [{ ...event('10:00:00', 'labeled'), created_at: 'yesterday' }];
    refuses(
      { scene: KEPT, events: undated },
      "GitHub's records of checks-ok and the pushes could not be read",
    );
    refuses({ scene: raised('fail') }, `${BUDGET} could not be read whole at ${SHAS.pushed}`);
  });

  it('judges the approval before it takes main in, starts the live evals or trusts a cut list', () => {
    const why = `the push changed ${BUDGET} beyond taking main into the branch`;
    refuses({ scene: CHANGED, behind: 2 }, why);
    refuses({ scene: CHANGED, cut: true }, why);
    const prompt = 'packages/domain/src/ai/triage/prompt.ts';
    const scene: Scene = {
      before: [prompt],
      after: [prompt],
      files: { [prompt]: { base: 'a\n', ours: 'b\n', pushed: 'c\n' } },
    };
    refuses({ scene }, `the push changed ${prompt} beyond taking main into the branch`);
    // With the approval standing, each goes on as before.
    const update = look({ scene: KEPT, behind: 2, refuses: 'gh api -X PUT' });
    expect(update.calls).toEqual([
      `gh api -X PUT repos/o/r/pulls/7/update-branch -f expected_head_sha=${SHAS.pushed}`,
    ]);
    expect(update.status).toBe(1);
    const evals = look({ scene, pushes: [made('09:00:00', SHAS.pushed)] });
    expect(evals.calls).toEqual([`gh workflow run agent-evals.yml --ref ${BRANCH}`]);
  });

  it('merges nothing and fails when the label cannot be taken off', () => {
    const result = look({ scene: CHANGED, refuses: REMOVED });
    expect(result.calls).toEqual([REMOVED]);
    expect(result.summary).toContain('checks-ok could not be taken off; it does not count.');
    expect(result.status).toBe(1);
  });

  it('leaves the label alone where it decides nothing', () => {
    const plain = look({
      scene: { before: [SCREEN], after: [SCREEN], files: {} },
      events: 'fail',
      pushes: 'fail',
    });
    expect(plain.calls).toEqual(MERGED);
    const held = look({ scene: CHANGED, labels: ['checks-ok', 'hold'] });
    expect(held.calls).toEqual([]);
    expect(held.summary).toContain('skip: labelled hold');
  });

  it('never runs a branch’s name', () => {
    const branch = 'fix/$(touch${IFS}pwned)`touch${IFS}pwned`';
    const kept = look({ scene: KEPT, branch });
    expect(kept.status).toBe(0);
    expect(kept.calls[1]).toBe(`gh api -X DELETE repos/o/r/git/refs/heads/${branch}`);
    expect(kept.left).toEqual([]);
    refuses(
      { scene: CHANGED, branch },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });
});

const PLAIN: Scene = { before: [SCREEN], after: [SCREEN], files: {} };

describe.skipIf(noJq)('what a look reads of a change', () => {
  it('comes from the tested commit, so force pushes out and back during the look hide nothing', () => {
    // A push to a harmless commit and back while the look reads: the pull request's own list shows
    // the harmless commit, and its head is the tested one at each read.
    const result = look({
      scene: CHANGED,
      labels: [],
      more: { 'pulls/7/files?per_page=100': [{ filename: SCREEN }] },
    });
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain(`skip: changes the checks (${BUDGET})`);
    expect(result.reads).toContain(`git/trees/${SHAS.pushed}?recursive=1`);
    expect(result.reads.filter((read) => read.startsWith('pulls/'))).toEqual([]);
  });

  it('is left to the next look when the branch moved meanwhile, the label with it', () => {
    const here = { headRefOid: SHAS.pushed };
    const away = { headRefOid: 'other-sha' };
    for (const scene of [PLAIN, KEPT, CHANGED]) {
      const moved = look({ scene, turns: [here, here, away] });
      expect(moved.calls).toEqual([]);
      expect(moved.summary).toBe(
        `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: the branch moved to other-sha during this look\n`,
      );
      expect(moved.status).toBe(0);
    }
    const sooner = look({ scene: PLAIN, turns: [here, away, here] });
    expect(sooner.calls).toEqual([]);
    expect(sooner.summary).toContain('skip: a newer commit than the one tested');
  });

  it('waits for the owner when a list is cut short or a package.json cannot be read', () => {
    const cut = look({ scene: PLAIN, labels: [], cut: true });
    expect(cut.calls).toEqual([]);
    expect(cut.summary).toContain('skip: more files than GitHub lists');
    const unread = look({
      scene: { after: [PACKAGE], files: { [PACKAGE]: { base: 'fail', pushed: 'fail' } } },
      more: { [`git/trees/${MAIN}?recursive=1`]: tree({}) },
      labels: [],
    });
    expect(unread.calls).toEqual([]);
    expect(unread.summary).toContain(`skip: changes the checks (${PACKAGE} (scripts))`);
  });

  it('finds a script changed, and lets another change of a package.json through', () => {
    const scene = (after: string): Scene => ({
      after: [PACKAGE],
      files: { [PACKAGE]: { base: manifest({ test: 'vitest' }), pushed: after } },
    });
    expect(look({ scene: scene(manifest({ test: 'true' })), labels: [] }).calls).toEqual([]);
    expect(look({ scene: scene(manifest({ test: 'vitest' }, '2.0.0')), labels: [] }).calls).toEqual(
      MERGED,
    );
  });

  it('finds a checks file that is deleted, or renamed away', () => {
    const gone: Scene = { after: [CI], files: { [CI]: { base: 'jobs:\n' } } };
    const deleted = look({ scene: gone, labels: [] });
    expect(deleted.summary).toContain(`skip: changes the checks (${CI})`);
    const renamed = look({
      scene: { after: [CI, 'ci.txt'], files: { ...gone.files, 'ci.txt': { pushed: 'jobs:\n' } } },
      labels: [],
    });
    expect(renamed.calls).toEqual([]);
  });

  it('judges a pull request of thousands of files', () => {
    const many = Array.from(
      { length: 3000 },
      (_, i) => `apps/web/src/a-folder-with-a-name/f${i}.ts`,
    );
    expect(look({ scene: { after: many, files: {} }, labels: [] }).calls).toEqual(MERGED);
    const checks = look({ scene: { after: [...many, CI], files: {} }, labels: [] });
    expect(checks.summary).toContain(`skip: changes the checks (${CI})`);
  });
});

describe.skipIf(noJq)('a merge that answers with an error', () => {
  const MERGE = 'gh pr merge';
  const open = { state: 'OPEN' };

  it('goes on to delete the branch and start CI on main when GitHub did merge (#265)', () => {
    for (const turns of [
      [open, open, open, { state: 'MERGED' }],
      // The merge takes a moment to show.
      [open, open, open, open, open, { state: 'MERGED' }],
    ]) {
      const result = look({ scene: PLAIN, refuses: MERGE, turns });
      expect(result.calls).toEqual(MERGED);
      expect(result.status).toBe(0);
    }
  });

  it('fails the run when it did not, and touches neither the branch nor main', () => {
    for (const last of [open, { state: 'CLOSED' }, { state: 'MERGED', headRefOid: 'other-sha' }]) {
      const result = look({ scene: PLAIN, refuses: MERGE, turns: [open, open, open, last] });
      expect(result.calls).toEqual(MERGED.slice(0, 1));
      expect(result.summary).toContain('GitHub did not merge it');
      expect(result.status).toBe(1);
    }
  });

  it('still starts CI on main when the branch cannot be deleted', () => {
    const result = look({ scene: PLAIN, refuses: 'gh api -X DELETE' });
    expect(result.calls).toEqual(MERGED);
    expect(result.status).toBe(1);
  });
});

describe.skipIf(noJq)('a pull request whose CI run failed', () => {
  const UPDATE = `gh api -X PUT repos/o/r/pulls/7/update-branch -f expected_head_sha=${SHAS.pushed}`;
  const failed = { scene: PLAIN, ci: 'failure' } as const;

  it('takes main in and is tested again once main has moved past the commit that failed', () => {
    const result = look({ ...failed, behind: 1, turns: [{}, {}, {}, { headRefOid: 'taken-sha' }] });
    expect(result.calls).toEqual([UPDATE, `gh workflow run ci.yml --ref ${BRANCH}`]);
    expect(result.status).toBe(0);
  });

  it('is not tried again on the main it failed on, nor merged', () => {
    const result = look(failed);
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain(
      'skip: its latest CI run did not pass, with main as it is now',
    );
    expect(result.status).toBe(0);
  });

  it('is left alone when it could not merge anyway', () => {
    expect(look({ ...failed, behind: 1, labels: ['hold'] }).calls).toEqual([]);
    expect(look({ ...failed, scene: KEPT, behind: 1, labels: [] }).calls).toEqual([]);
    refuses(
      { ...failed, scene: CHANGED, behind: 1 },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });

  it('is left to a person when main conflicts with it, without failing each look', () => {
    const result = look({ ...failed, behind: 1, refuses: 'gh api -X PUT' });
    expect(result.calls).toEqual([UPDATE]);
    expect(result.summary).toContain('take main into it by hand');
    expect(result.status).toBe(0);
  });
});
