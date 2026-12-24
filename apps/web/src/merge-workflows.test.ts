import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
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

/**
 * The files pnpm takes scripts, hooks or settings from, beside the `scripts` of a package.json: all
 * tried with the installed pnpm. The repository holds only the root's `pnpm-workspace.yaml`.
 */
const PNPM_FILES = [
  'package.yaml',
  'package.json5',
  '.pnpmfile.cjs',
  '.pnpmfile.mjs',
  '.npmrc',
  'binding.gyp',
  'pnpm-workspace.yaml',
];

/** The other files that decide what the checks run or read, each where it stands or would stand. */
const TOOL_FILES = [
  'apps/new/jest.config.js',
  'apps/new/vite.config.ts',
  'apps/new/node_modules/.bin/node',
  '.gitattributes',
  '.node-version',
  'packages/domain/src/ai/default-model.ts',
];

/**
 * The settings, ignore files and programs that decide whether a check can fail, each where it stands
 * or would stand.
 */
const CHECK_FILES = [
  '.turbo/cache/0a1b2c3d4e5f6071.tar.zst',
  '.gitleaks.toml',
  'tsconfig.base.json',
  'packages/new/tsconfig.build.json',
  'packages/new/jsconfig.json',
  'apps/web/tsconfig.tsbuildinfo',
  'tools/lint/run.mjs',
  'tools/copy-lint/src/rules.ts',
  'apps/web/scripts/check-js-budget.ts',
  'apps/web/scripts/js-budget.ts',
  'packages/tokens/scripts/build-css.ts',
  'packages/db/drizzle.config.ts',
  'apps/web/e2e/setup/server-env.ts',
  'apps/web/e2e/support/parts.ts',
  'tools/load/check-harness.mjs',
  'tools/load/lib/harness.js',
  'packages/db/tests/global-setup.ts',
  'apps/web/tests/file-setup.ts',
  'apps/field/src/test/setup.ts',
  'apps/field/babel.config.js',
  'apps/field/.babelrc.json',
  '.prettierrc',
  'packages/new/prettier.config.mjs',
  '.prettierignore',
  'packages/new/.gitignore',
  '.editorconfig',
  '.env',
];

const PLAYWRIGHT_CONFIG = 'apps/web/playwright.config.ts';

/**
 * The repository's own files that a program of the web app loads by its imports (`import()` and
 * types included), followed as far as they lead. An import that leads to no file is given by its
 * own words, so that it is not passed over.
 */
function ownImports(entry: string, text = readFileSync(`${root}${entry}`, 'utf8')): string[] {
  const options: ts.CompilerOptions = {
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowJs: true,
    resolveJsonModule: true,
    paths: { '@/*': [`${root}apps/web/src/*`] },
  };
  const found = new Set<string>();
  const follow = (file: string, source: string): void => {
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (isBuiltin(fileName)) continue;
      const target = ts.resolveModuleName(fileName, join(root, file), options, ts.sys)
        .resolvedModule?.resolvedFileName;
      const path = target === undefined ? fileName : relative(root, target).replaceAll('\\', '/');
      if (path.includes('node_modules/') || found.has(path)) continue;
      found.add(path);
      if (target !== undefined) follow(path, readFileSync(target, 'utf8'));
    }
  };
  follow(entry, text);
  return [...found].sort();
}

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
      '(vitest|vite|playwright)',
      'jest',
      'eslint\\\\.config',
      '".gitleaksignore"',
      'pnpm-workspace\\\\.yaml$',
      'js-budget\\\\.json$',
      'lighthouserc\\\\.json$',
    ]) {
      expect(rule).toContain(part);
    }
  });

  it('wait for the owner on every file pnpm takes scripts, hooks or settings from', () => {
    const waits = checksRule(RULE_LINES);
    for (const name of PNPM_FILES) {
      for (const path of [name, `packages/new/${name}`, `tools/a/b/${name}`]) {
        expect({ path, waits: waits(path) }).toEqual({ path, waits: true });
      }
    }
    // A package.json is judged by some of its keys; pnpm reads none of the others.
    for (const path of [
      'package.json',
      'packages/db/package.json',
      'pnpm-lock.yaml',
      'packages/db/package.yml',
      'packages/db/my-package.yaml',
      'packages/db/package.yaml.md',
      'packages/db/package.yaml/readme.md',
      'packages/db/src/package-json5.ts',
      'packages/db/src/npmrc.ts',
      'packages/db/.npmrc.example',
      'packages/db/pnpmfile.cjs',
      'packages/db/src/binding.ts',
      'docs/pnpm-workspace.yaml.md',
      'infra/aws/files.yaml',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: false });
    }
  });

  it('wait for the owner on the configs, tools and attributes the checks run with', () => {
    const waits = checksRule(RULE_LINES);
    for (const path of [
      ...TOOL_FILES,
      'jest.config.json',
      'apps/field/jest.config.mts',
      'apps/field/jest.unit.config.cjs',
      'packages/new/vite.config.mjs',
      'node_modules/vitest/package.json',
      'packages/new/.gitattributes',
      'packages/new/.node-version',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: true });
    }
    for (const path of [
      'apps/field/metro.config.js',
      'apps/field/src/test/jest-globals.d.ts',
      'docs/jest.config.md',
      'docs/node_modules.md',
      'packages/new/src/vite.ts',
      'packages/new/src/invite.config.ts',
      'packages/new/gitattributes.ts',
      'packages/domain/src/ai/default-model.test.ts',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: false });
    }
  });

  it('wait for the owner on what decides whether a check can fail', () => {
    const waits = checksRule(RULE_LINES);
    for (const path of [
      ...CHECK_FILES,
      'packages/new/.turbo/config.json',
      'apps/field/babel.config.json',
      'packages/new/.prettierrc.mjs',
      'packages/new/.env',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: true });
    }
    for (const path of [
      '.env.example',
      'apps/voice-agent/.env.example',
      'apps/web/e2e/setup/seed.ts',
      'apps/web/e2e/setup/orders.ts',
      'apps/web/e2e/support/sign-in.ts',
      'apps/web/e2e/support/snap.ts',
      'tools/load/run.js',
      'tools/load/lib/harness.test.mjs',
      'tools/load/lib/summary.js',
      'apps/web/scripts/demo-data.ts',
      'apps/web/scripts/js-budget.test.ts',
      'apps/field/src/test/fake-api.ts',
      'packages/db/seeds/index.ts',
      'packages/db/tests/security/isolation.test.ts',
      'packages/domain/src/setup.ts',
      'packages/tokens/src/css.ts',
      'tools/copy-lint/copy-lint.config.json',
      'tools/integration/heavy.sh',
      'docs/gitleaks.toml.md',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: false });
    }
  });

  it('wait for the owner on every file the Playwright config imports', () => {
    const waits = checksRule(RULE_LINES);
    const unnamed = (paths: string[]) => paths.filter((path) => !waits(path));
    const imported = ownImports(PLAYWRIGHT_CONFIG);
    expect(imported).toContain('apps/web/e2e/setup/server-env.ts');
    // A file listed here decides which journeys run: name it in CHECKS_PATH and in CHECK_FILES.
    expect(unnamed(imported)).toEqual([]);
    // Each way to import is read: a new one in a copy of the config is found, with what it leads to.
    const config = readFileSync(`${root}${PLAYWRIGHT_CONFIG}`, 'utf8');
    for (const [line, files] of [
      ["import './e2e/support/clock';", ['apps/web/e2e/support/clock.ts']],
      ["export * from '@/screens/ist';", ['apps/web/src/screens/ist.ts']],
      [
        "import { signIn } from './e2e/support/sign-in';",
        ['apps/web/e2e/support/sign-in.ts', 'apps/web/e2e/support/totp.ts'],
      ],
      ["await import('../../tools/lint/none.mjs');", ['../../tools/lint/none.mjs']],
    ] as const) {
      expect(unnamed(ownImports(PLAYWRIGHT_CONFIG, `${line}\n${config}`))).toEqual(
        expect.arrayContaining([...files]),
      );
    }
  });

  it('are the same files in any capitals, as a Windows runner reads them', () => {
    const waits = checksRule(RULE_LINES);
    for (const path of [
      'packages/new/PACKAGE.YAML',
      'packages/new/Package.Json5',
      'packages/new/Pnpm-Workspace.yaml',
      'packages/new/Node_Modules/.bin/node',
      '.GitHub/workflows/ci.yml',
      '.GITLEAKSIGNORE',
      'Turbo.json',
      'apps/tally-connector/Vitest.Config.ts',
    ]) {
      expect({ path, waits: waits(path) }).toEqual({ path, waits: true });
    }
    // The rule compares small letters, so a capital in one of its own names would never match.
    expect(CHECKS_PATH).toBe(CHECKS_PATH.toLowerCase());
  });

  it('wait for the owner on a change of an agent’s prompt or its live evals (AU1)', () => {
    const waits = checksRule(RULE_LINES);
    for (const path of [
      'packages/domain/src/ai/copilot/prompt.ts',
      'packages/domain/src/ai/triage/prompt.ts',
      'packages/domain/src/ai/agent-defaults.ts',
      'packages/domain/src/ai/default-model.ts',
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
 * `. == "…"` an exact name (jq's string escapes are JSON's), any one of them enough, on the path
 * in small letters.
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
  expect(lines[0]).toBe('def checks_path: ascii_downcase |');
  expect(parts.length).toBe(lines.length - 1);
  return (path) => parts.some((part) => part(path.toLowerCase()));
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
const PACKAGE_KEYS = block(AUTOMERGE, 'PACKAGE_KEYS:');
const LOCK_KEYS = block(AUTOMERGE, 'LOCK_KEYS:');
const READ_FILE = block(AUTOMERGE, 'READ_FILE:');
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

/** The name git gives a file's text. */
const blobSha = (text: string) =>
  createHash('sha1')
    .update(`blob ${Buffer.byteLength(text)}\0`)
    .update(text)
    .digest('hex');

/** GitHub's contents answer for a file, its base64 broken into lines as GitHub sends it. */
const contents = (text: string) => ({
  type: 'file',
  sha: blobSha(text),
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
  /** The files each comparison lists, no comparison at all, or a failed reply. */
  before?: string[] | 'fail' | null;
  after?: string[] | 'fail' | null;
  /** The merge bases; main did not move unless `later` is given. */
  later?: boolean;
  /** The text of each file at each commit (absent where not given), or a reply of its own. */
  files: Record<string, Partial<Record<'base' | 'theirs' | 'ours' | 'pushed', Reply>>>;
  noMergeBase?: boolean;
  /**
   * `jq` fails inside a command substitution: where the files of a push are listed or
   * where a look compares two lockfiles.
   */
  judgingFails?: boolean;
}

/** A name as part of an address, each of its parts %-encoded as jq's `@uri` does it. */
const address = (name: string) =>
  name
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replace(
        /[!'()*]/g,
        (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');

const SHAS = { base: MAIN, theirs: LATER_MAIN, ours: 'before-sha', pushed: 'after-sha' } as const;

/**
 * A stand-in for `gh`: a read answers from FAKE_REPLIES by its address (`pr view <number>` and
 * `pr list` for the pull requests, `-f` fields added to the address) through its own `--json` and
 * `--jq`, `"fail"` as a failed reply, an address it does not know as 404 and `{ turns }` as one
 * reply after another, the last one again and again. Each read is written to FAKE_READS. Anything
 * that changes GitHub is only written to FAKE_CALLS, and fails when it starts with FAKE_REFUSES.
 *
 * It takes an address apart as the real client and GitHub do: `#` ends it, the first `?` starts its
 * query, a control character or a stray `%` is refused, and the path is decoded; `contents/` reads
 * main where no `ref` is left. The replies are named by the address's own spelling (`address()`), so
 * a name put into an address as it is reaches another file or branch here too.
 */
const FAKE_GH = `
parsed() {
  local path=$1 query='' plain
  case "$path" in
    *[[:cntrl:]]*) echo 'parse: net/url: invalid control character in URL' >&2; return 1 ;;
  esac
  path=\${path%%#*}
  case "$path" in *\\?*) query=\${path#*\\?}; path=\${path%%\\?*} ;; esac
  if [[ "$path" =~ %([^0-9A-Fa-f]|.[^0-9A-Fa-f]|.?$) ]]; then
    echo 'parse: invalid URL escape' >&2; return 1
  fi
  path=\${path//\\\\/\\\\\\\\}
  printf -v plain '%b' "\${path//%/\\\\x}"
  case "$plain" in
    */contents/*) query=$(tr '&' '\\n' <<< "$query" | grep '^ref=' || true) ;;
  esac
  command jq -rn --arg path "$plain" --arg query "$query" \\
    '($path | split("/") | map(@uri) | join("/")) + (if $query == "" then "" else "?" + $query end)'
}
gh() {
  local key='' filter=. method=GET fields='' asked='' limit=null api='' reply turn call="gh $*"
  case "$1 $2" in
    "pr view") key="pr view $3"; shift 3 ;;
    "pr list") key="pr list"; limit=30; shift 2 ;;
    "api "*) api=yes; shift ;;
    *) method=OTHER; set -- ;;
  esac
  while [ $# -gt 0 ]; do
    case "$1" in
      --paginate) ;;
      --state | --base) shift ;;
      --limit) limit=$2; shift ;;
      --json) asked=$2; shift ;;
      --jq) filter=$2; shift ;;
      -X) method=$2; shift ;;
      -f) fields="$fields&$2"; shift ;;
      *) key=$1 ;;
    esac
    shift
  done
  if [ -n "$api" ]; then
    reply=$key
    key=$(parsed "$reply") || return 1
    call=\${call/"$reply"/"$key"}
  fi
  if [ "$method" != GET ]; then
    echo "$call" >> "$FAKE_CALLS"
    if [ -n "\${FAKE_REFUSES:-}" ] && [ "\${call#"$FAKE_REFUSES"}" != "$call" ]; then return 1; fi
    return 0
  fi
  if [ -n "$fields" ]; then key="$key?\${fields#&}"; fi
  key=\${key#repos/o/r/}
  turn=$(grep -c -x -F -- "$key" "$FAKE_READS")
  echo "$key" >> "$FAKE_READS"
  reply=$(command jq -c --arg k "$key" --argjson turn "$turn" --arg asked "$asked" --argjson limit "$limit" \\
    'def only: with_entries(select(.key as $name | $asked | split(",") | index($name) != null));
     .[$k] | if type == "object" and has("turns") then .turns[$turn] // .turns[-1] else . end
     | if $asked == "" or . == null or . == "fail" then .
       elif type == "array" then .[:$limit] | map(only) else only end' \\
    "$FAKE_REPLIES")
  if [ "$reply" = null ]; then
    echo '{"message":"Not Found"}'; echo "gh: Not Found (HTTP 404)" >&2; return 1
  elif [ "$reply" = '"fail"' ]; then
    echo '{"message":"Server Error"}'; echo "gh: Server Error (HTTP 502)" >&2; return 1
  fi
  command jq -r "$filter" <<< "$reply"
}
jq() {
  if [ -n "\${FAKE_JUDGING_FAILS:-}" ] && [ "\${2%"$FAKE_JUDGING_FAILS"}" != "$2" ]; then return 5; fi
  command jq "$@"
}
sleep() { :; }
# Outside a repository git takes its own default for a file's name, which Git 3 makes SHA-256.
git() {
  if [ "$1" = hash-object ]; then sha256sum | cut -d ' ' -f 1; else command git "$@"; fi
}
export -f gh git jq parsed sleep
`;

type Replies = Record<string, unknown>;

/** GitHub's answers about a scene's files: the two comparisons and each file at each commit. */
function repliesFor(scene: Scene): Replies {
  const replies: Replies = {};
  const compare = (sha: string, files: Scene['before'], mergeBase: string) => {
    if (files === null || files === undefined) return;
    if (files === 'fail') {
      replies[`compare/refs/heads/main...${sha}`] = files;
      return;
    }
    replies[`compare/refs/heads/main...${sha}`] = {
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
      replies[`contents/${address(path)}?ref=${SHAS[side as keyof typeof SHAS]}`] =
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
      PACKAGE_KEYS,
      LOCK_KEYS,
      READ_FILE,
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
        (name) =>
          ![
            'summary',
            'calls',
            'reads',
            'answers',
            'error',
            'response',
            'file',
            'checks-ok',
          ].includes(name),
      ),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Judges a push from `ours` to `pushed`, as the workflow judges what came after the label. */
function push(scene: Scene, more: Replies = {}): Ran {
  return run(
    PUSH_JUDGE,
    { ...repliesFor(scene), ...more },
    {
      BASE_REF: 'refs/heads/main',
      BEFORE: SHAS.ours,
      AFTER: SHAS.pushed,
      FAKE_JUDGING_FAILS: scene.judgingFails === true ? 'judged' : '',
    },
  );
}

function stays(scene: Scene): void {
  const result = push(scene);
  expect(result.stdout).toBe('stands\n');
  expect(result.status).toBe(0);
}

function lapses(scene: Scene, why: string): void {
  const result = push(scene);
  expect(result.stdout).toBe(`lapse\t${why}\n`);
  expect(result.status).toBe(0);
}

/** GitHub failed to hand something over, which says nothing about the approval. */
function cannotRead(scene: Scene, what: string, more: Replies = {}): void {
  const result = push(scene, more);
  expect(result.stdout).toBe(`unread\t${what}\n`);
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

  // Whether a file the pull request adds or deletes is absent, never empty.
  const OWN_JOBS = workflow(['pnpm lint'], ['pnpm test']);

  it('keeps a file the pull request added, and one it deleted, through a re-take', () => {
    stays({
      before: [CI, 'lighthouserc.json'],
      after: [CI, 'lighthouserc.json'],
      later: true,
      files: {
        [CI]: { ours: OWN_JOBS, pushed: OWN_JOBS },
        'lighthouserc.json': { base: '{}\n', theirs: '{}\n' },
      },
    });
  });

  it.each<{ file: string; scene: Scene; why: string }>([
    {
      file: 'added by the pull request, then emptied by a push',
      scene: { before: [CI], after: [CI], files: { [CI]: { ours: OWN_JOBS, pushed: '' } } },
      why: `the push changed ${CI} beyond taking main into the branch`,
    },
    {
      file: 'added by the pull request, then deleted by a push',
      scene: { before: [CI], after: [], files: { [CI]: { ours: OWN_JOBS } } },
      why: `the push changed ${CI} beyond taking main into the branch`,
    },
    // An empty file is not an absent one.
    {
      file: 'added empty, then deleted',
      scene: {
        before: ['.gitleaksignore'],
        after: [],
        files: { '.gitleaksignore': { ours: '' } },
      },
      why: 'the push changed .gitleaksignore beyond taking main into the branch',
    },
    {
      file: 'deleted, then put back empty',
      scene: {
        before: ['.gitleaksignore'],
        after: [],
        files: { '.gitleaksignore': { base: '', pushed: '' } },
      },
      why: 'the push changed .gitleaksignore beyond taking main into the branch',
    },
    {
      file: 'deleted by the pull request while main changed it, a conflict',
      scene: {
        before: ['lighthouserc.json'],
        after: ['lighthouserc.json'],
        later: true,
        files: { 'lighthouserc.json': { base: '{}\n', theirs: '{"ci":{}}\n' } },
      },
      why: 'taking main into the branch conflicts in lighthouserc.json',
    },
  ])('judges a file as absent, not empty: $file', ({ scene, why }) => {
    lapses(scene, why);
  });

  it('keeps the scripts main changed alone', () => {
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
  });

  it('lapses on scripts main and the pull request both changed', () => {
    const test = 'vitest run';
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
      `the push changed scripts.test of ${PACKAGE} beyond taking main into the branch`,
    );
  });

  it('lapses on scripts changed by the push', () => {
    const test = 'vitest run';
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
      `the push changed scripts.e2e of ${PACKAGE} beyond taking main into the branch`,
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
      `the keys of ${PACKAGE} could not be read at ${SHAS.pushed}`,
    );
  });

  it('lapses when a file is not given whole or a commit cannot be compared, not on a failed read', () => {
    const own = { base: budget(ROUTES), ours: budget(OWN), pushed: budget(OWN) };
    cannotRead(
      { before: [BUDGET], after: [BUDGET], files: { [BUDGET]: { ...own, base: 'fail' } } },
      `${BUDGET} could not be read at ${MAIN}`,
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
    cannotRead(
      { before: [BUDGET], after: 'fail', files: { [BUDGET]: own } },
      'the comparison of the pushed commit with main could not be read',
    );
    cannotRead(
      { before: 'fail', after: [BUDGET], files: { [BUDGET]: own } },
      'the comparison of the commit before the push with main could not be read',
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

  it('lapses when a file the comparison lists is at none of the commits', () => {
    // A name that is not UTF-8 is listed with its bytes replaced, and the address of that name
    // finds nothing at any commit: that is no file left as it was.
    const unreadable = '.github/workflows/a\ufffd.yml';
    lapses(
      { before: [SCREEN], after: [SCREEN, unreadable], files: {} },
      `${address(unreadable)} is listed by GitHub and found at none of the commits`,
    );
  });

  it('lapses once, with one line, when a command fails inside a substitution', () => {
    const result = push({
      before: [BUDGET],
      after: [BUDGET],
      judgingFails: true,
      files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: budget(OWN) } },
    });
    expect(result.stdout).toBe('lapse\tthe push could not be judged\n');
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
  actor: { login: string } | null;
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
const event = (
  time: string,
  name: string,
  label: string | null = 'checks-ok',
  actor: string | null = 'techaust',
): IssueEvent => ({
  id: (eventId += 1),
  event: name,
  label: label === null ? null : { name: label },
  created_at: at(time),
  actor: actor === null ? null : { login: actor },
});

/** What APPROVED_COMMIT answers, the pushes given oldest first. */
function approvedCommit(events: IssueEvent[], pushes: Push[], tested: string): string {
  const read = events.map((one) => ({
    ...one,
    label: one.label?.name ?? null,
    actor: one.actor?.login ?? null,
  }));
  const program = `${APPROVED_COMMIT} approved`;
  const result = spawnSync('jq', ['-rs', '--arg', 'tested', tested, program], {
    input: `${JSON.stringify(read)}\n${JSON.stringify([...pushes].reverse())}\n`,
    encoding: 'utf8',
  });
  expect(result.stderr).toBe('');
  return result.stdout.trimEnd();
}

const DOUBT = {
  noLabel: 'lapse\tGitHub has no record of when checks-ok was added',
  noHead: 'lapse\tGitHub has no record of the commit checks-ok was added to',
  close: 'lapse\ta push reached the branch less than 15 minutes before checks-ok was added',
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

  it('is not known when anyone but the owner’s account added the label last', () => {
    const bot = event('10:00:00', 'labeled', 'checks-ok', 'github-actions[bot]');
    const refused = (who: string) => `lapse\tchecks-ok was added by ${who}, not by the owner`;
    expect(approvedCommit([bot], branch, 'b')).toBe(refused('github-actions[bot]'));
    // The owner's earlier label does not carry over to one a workflow took off and added again.
    const owners = event('09:50:00', 'labeled');
    const off = event('09:55:00', 'unlabeled', 'checks-ok', 'github-actions[bot]');
    expect(approvedCommit([owners, off, bot], branch, 'b')).toBe(refused('github-actions[bot]'));
    expect(approvedCommit([event('10:00:00', 'labeled', 'checks-ok', null)], branch, 'b')).toBe(
      refused('an account GitHub does not name'),
    );
  });

  it('is not known when the label came before the head’s own record, or with it', () => {
    expect(approvedCommit([label], [], 'b')).toBe(DOUBT.noHead);
    // The branch's first record is after the label, or in the minutes before it.
    expect(approvedCommit([label], [pushed('10:02:00', 'a', 'b')], 'b')).toBe(DOUBT.noHead);
    expect(approvedCommit([label], [made('09:59:58', 'b')], 'b')).toBe(DOUBT.close);
    // GitHub's records do not hold the tested head yet.
    expect(approvedCommit([label], branch, 'c')).toBe(DOUBT.broken);
  });

  it('is not known when a push came within 15 minutes before the label or in its second', () => {
    for (const time of ['09:45:01', '09:59:00', '09:59:59', '10:00:00']) {
      const close = [...branch, pushed(time, 'b', 'c')];
      expect({ time, answer: approvedCommit([label], close, 'c') }).toEqual({
        time,
        answer: DOUBT.close,
      });
    }
    expect(approvedCommit([label], [...branch, pushed('09:45:00', 'b', 'c')], 'c')).toBe(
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

/** When a label counts again after these pushes, as the owner reads it (India's time). */
function addFrom(pushes: Push[]): string {
  const result = spawnSync('jq', ['-r', `${APPROVED_COMMIT} add_from`], {
    input: JSON.stringify([...pushes].reverse()),
    encoding: 'utf8',
  });
  expect(result.stderr).toBe('');
  return result.stdout.trimEnd();
}

describe.skipIf(noJq)('the time a label counts again', () => {
  it('is 15 minutes after the newest push, up to the next minute, in India’s time', () => {
    expect(addFrom([made('09:00:00', 'a'), pushed('09:30:00', 'a', 'b')])).toBe(
      '15:15 on 22-12-2026',
    );
    expect(addFrom([made('18:20:01', 'a')])).toBe('00:06 on 23-12-2026');
    expect(addFrom([])).toBe('');
  });

  it('is one the rule then accepts', () => {
    const pushes = [made('09:00:00', 'a'), pushed('09:30:20', 'a', 'b')];
    expect(addFrom(pushes)).toBe('15:16 on 22-12-2026');
    expect(approvedCommit([event('09:46:00', 'labeled')], pushes, 'b')).toBe('approved\tb');
    expect(approvedCommit([event('09:45:00', 'labeled')], pushes, 'b')).toBe(DOUBT.close);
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
  turns?: { headRefOid?: string; state?: string; baseRefName?: string; labels?: object[] }[];
  /** The files that are no plain file at the tested commit, by GitHub's mode for them. */
  modes?: Record<string, string>;
  author?: string;
  title?: string;
  /** When main was last pushed to; the CI run was made at 11:00. */
  mainPushed?: string;
  /** Replies of its own, over those of the scene. */
  more?: Replies;
  refuses?: string;
}

/** The files of a commit as GitHub lists them, a file's text in place of its id. */
function tree(
  files: Record<string, unknown>,
  truncated = false,
  modes: Record<string, string> = {},
) {
  const blobs = Object.entries<unknown>({ ...files, 'README.md': 'same' }).flatMap(
    ([path, text]) =>
      text === undefined
        ? []
        : [{ path, mode: modes[path] ?? '100644', type: 'blob', sha: JSON.stringify(text) }],
  );
  return { truncated, tree: [{ path: 'apps', mode: '040000', type: 'tree', sha: 'x' }, ...blobs] };
}

function look(options: Look): Ran {
  const { scene, events = LABELLED, pushes = PUSHED_SINCE, branch = BRANCH } = options;
  const later = scene.later === true;
  // The two commits' files: those of the scene, and any other the pull request changes.
  const from: Record<string, unknown> = {};
  const to: Record<string, unknown> = {};
  for (const path of scene.after === 'fail' ? [] : (scene.after ?? [])) {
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
    author: { login: options.author ?? 'techaust' },
    title: options.title ?? 'fix: x',
  };
  return run(
    STEP,
    {
      ...repliesFor(scene),
      'git/ref/heads/main': { object: { sha: 'main-sha' } },
      [`compare/main-sha...${SHAS.pushed}`]: {
        behind_by: options.behind ?? 0,
        merge_base_commit: { sha: later ? LATER_MAIN : MAIN },
      },
      'activity?ref=refs/heads/main&per_page=1': [
        pushed(options.mainPushed ?? '12:00:00', 'x', 'main-sha', 'pr_merge'),
      ],
      'pr view 7': { turns: (options.turns ?? [{}]).map((turn) => ({ ...pr, ...turn })) },
      [`git/trees/${later ? LATER_MAIN : MAIN}?recursive=1`]: tree(from),
      [`git/trees/${SHAS.pushed}?recursive=1`]: tree(to, options.cut, options.modes),
      [`actions/workflows/ci.yml/runs?head_sha=${SHAS.pushed}&per_page=20`]: {
        workflow_runs: [
          {
            event: 'pull_request',
            status: 'completed',
            conclusion: options.ci ?? 'success',
            created_at: at('11:00:00'),
          },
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
    {
      ONE_PULL_REQUEST: '7',
      FAKE_REFUSES: options.refuses ?? '',
      FAKE_JUDGING_FAILS: scene.judgingFails === true ? 'lock_changes' : '',
    },
  );
}

/** The agents' live evals passed on the tested commit, for a path that waits for them too. */
const EVALS_PASSED: Replies = {
  [`actions/workflows/agent-evals.yml/runs?head_sha=${SHAS.pushed}&per_page=20`]: {
    workflow_runs: [
      {
        event: 'pull_request',
        status: 'completed',
        conclusion: 'success',
        created_at: at('11:00:00'),
      },
    ],
  },
};

const PROMPT = 'packages/domain/src/ai/triage/prompt.ts';
const PROMPTED: Scene = {
  before: [PROMPT],
  after: [PROMPT],
  files: { [PROMPT]: { base: 'a\n', ours: 'b\n', pushed: 'c\n' } },
};

/** A pull request that raises a budget, and what a push left of it. */
const raised = (after: Reply): Scene => ({
  before: [BUDGET],
  after: [BUDGET],
  files: { [BUDGET]: { base: budget(ROUTES), ours: budget(OWN), pushed: after } },
});
const KEPT = raised(budget(OWN));
const CHANGED = raised(budget({ ...OWN, '/leads': 900 }));

/** The label is taken off, and the summary says why and when the owner may add it again. */
function refuses(options: Look, why: string, from = '16:15'): void {
  const result = look(options);
  expect(result.calls).toEqual([REMOVED]);
  expect(result.summary).toBe(
    `Pull request 7 on ${options.branch ?? BRANCH} at ${SHAS.pushed}: skip: ${why}; checks-ok taken off. The owner reads the pull request again and then adds checks-ok, no earlier than ${from} on 22-12-2026 (India time); a further push moves that time.\n`,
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
  });

  it('takes the label off when the first checks file came after it', () => {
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
      'a push reached the branch less than 15 minutes before checks-ok was added',
      '15:45',
    );
  });

  it('takes the label off when a push came while the owner read, and says when to add it', () => {
    // The owner opened the pull request at the first commit and labelled the page still open.
    refuses(
      {
        scene: CHANGED,
        pushes: [made('09:00:00', SHAS.ours), pushed('09:52:30', SHAS.ours, SHAS.pushed)],
      },
      'a push reached the branch less than 15 minutes before checks-ok was added',
      '15:38',
    );
  });

  it('takes the label off when a workflow of the branch added it', () => {
    refuses(
      {
        scene: CHANGED,
        pushes: [made('09:00:00', SHAS.pushed)],
        events: [event('10:00:00', 'labeled', 'checks-ok', 'github-actions[bot]')],
      },
      'checks-ok was added by github-actions[bot], not by the owner',
      '14:45',
    );
  });

  it('is judged against the branch main, not a tag of that name', () => {
    // The tag stands on the pushed commit, so nothing differs from it.
    const nothing = { merge_base_commit: { sha: SHAS.pushed }, files: [] };
    refuses(
      {
        scene: CHANGED,
        more: {
          [`compare/main...${SHAS.ours}`]: nothing,
          [`compare/main...${SHAS.pushed}`]: nothing,
        },
      },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });

  it('takes the label off when the records do not read as records', () => {
    const undated = [{ ...event('10:00:00', 'labeled'), created_at: 'yesterday' }];
    refuses(
      { scene: KEPT, events: undated },
      "GitHub's records of checks-ok and the pushes do not read as records",
    );
  });

  it.each<{ what: string; options: Look }>([
    {
      what: "GitHub's record of checks-ok could not be read",
      options: { scene: KEPT, events: 'fail' },
    },
    {
      what: "GitHub's records of the pushes could not be read",
      options: { scene: KEPT, pushes: 'fail' },
    },
    {
      what: `${BUDGET} could not be read at ${SHAS.pushed}`,
      options: { scene: raised('fail') },
    },
    {
      what: 'the comparison of the commit before the push with main could not be read',
      options: { scene: { ...KEPT, before: 'fail' } },
    },
  ])('merges nothing and leaves the label on when $what', ({ what, options }) => {
    const result = look(options);
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(
      `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: ${what}; checks-ok stays on and the next look tries again.\n`,
    );
    expect(result.status).toBe(1);
  });

  it.each<{ before: string; options: Look; path: string }>([
    { before: 'takes main in', options: { scene: CHANGED, behind: 2 }, path: BUDGET },
    { before: 'trusts a cut list', options: { scene: CHANGED, cut: true }, path: BUDGET },
    { before: 'starts the live evals', options: { scene: PROMPTED }, path: PROMPT },
  ])('judges the approval before it $before', ({ options, path }) => {
    refuses(options, `the push changed ${path} beyond taking main into the branch`);
  });

  it('takes main in once the approval stands', () => {
    const update = look({ scene: KEPT, behind: 2, refuses: 'gh api -X PUT' });
    expect(update.calls).toEqual([
      `gh api -X PUT repos/o/r/pulls/7/update-branch -f expected_head_sha=${SHAS.pushed}`,
    ]);
    expect(update.status).toBe(1);
  });

  it('starts the live evals once the approval stands', () => {
    const evals = look({ scene: PROMPTED, pushes: [made('09:00:00', SHAS.pushed)] });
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

  const COMMANDS = 'fix/$(touch${IFS}pwned)`touch${IFS}pwned`';

  it('never runs a branch’s name when it merges', () => {
    const kept = look({ scene: KEPT, branch: COMMANDS });
    expect(kept.status).toBe(0);
    expect(kept.calls[1]).toBe(`gh api -X DELETE repos/o/r/git/refs/heads/${address(COMMANDS)}`);
    expect(kept.left).toEqual([]);
  });

  it('never runs a branch’s name when it takes the label off', () => {
    refuses(
      { scene: CHANGED, branch: COMMANDS },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });
});

describe.skipIf(noJq).each([...PNPM_FILES.map((name) => `packages/new/${name}`), ...TOOL_FILES])(
  'a look at a pull request with %s',
  (path) => {
    const draft = 'packages/new/draft.txt';
    const one = 'scripts:\n  test: vitest run\n';
    const other = 'scripts:\n  test: "true"\n';

    describe.each<{ change: string; scene: Scene }>([
      { change: 'added', scene: { after: [path], files: { [path]: { pushed: one } } } },
      {
        change: 'changed',
        scene: { after: [path], files: { [path]: { base: one, pushed: other } } },
      },
      { change: 'deleted', scene: { after: [path], files: { [path]: { base: one } } } },
      {
        change: 'renamed to',
        scene: { after: [draft, path], files: { [draft]: { base: one }, [path]: { pushed: one } } },
      },
    ])('$change', ({ scene }) => {
      it('waits for the label', () => {
        const result = look({ scene, labels: [], events: [] });
        expect(result.calls).toEqual([]);
        expect(result.summary).toBe(
          `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: changes the checks (${path}); waits for the owner's checks-ok label\n`,
        );
        expect(result.status).toBe(0);
      });

      it('merges with the label, nothing pushed since', () => {
        const result = look({ scene, pushes: [made('09:00:00', SHAS.pushed)], more: EVALS_PASSED });
        expect(result.calls).toEqual(MERGED);
        expect(result.status).toBe(0);
      });
    });

    it('takes the label off when a push after it added the file', () => {
      refuses(
        { scene: { before: [SCREEN], after: [SCREEN, path], files: { [path]: { pushed: one } } } },
        `the push changed ${path} beyond taking main into the branch`,
      );
    });
  },
);

// One of them in capitals, so that jq's own small letters are run and not only the predicate's.
describe.skipIf(noJq).each([...CHECK_FILES, 'packages/new/PACKAGE.YAML'])(
  'a change of %s',
  (path) => {
    it('waits for the label', () => {
      const result = look({
        scene: { after: [path], files: { [path]: { base: 'a\n', pushed: 'b\n' } } },
        labels: [],
        events: [],
      });
      expect(result.calls).toEqual([]);
      expect(result.summary).toBe(
        `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: changes the checks (${path}); waits for the owner's checks-ok label\n`,
      );
    });

    it('ends the approval when it is pushed after the label', () => {
      lapses(
        { before: [SCREEN], after: [SCREEN, path], files: { [path]: { pushed: 'b\n' } } },
        `the push changed ${path} beyond taking main into the branch`,
      );
    });
  },
);

/** A package.json as an ordinary one stands, with some of its keys changed. */
const packageJson = (keys: Record<string, unknown> = {}) =>
  `${JSON.stringify(
    {
      name: '@shakti/new',
      version: '1.0.0',
      scripts: { test: 'vitest run' },
      dependencies: { '@shakti/contracts': 'workspace:*', zod: '^4.1.0' },
      devDependencies: { typescript: '~5.9.3', vitest: '^5.1.2' },
      ...keys,
    },
    null,
    2,
  )}\n`;

const repackaged = (base: string, pushed: string): Scene => ({
  before: [PACKAGE],
  after: [PACKAGE],
  files: { [PACKAGE]: { base, ours: base, pushed } },
});

const KEYS: { key: string; one: unknown; other: unknown }[] = [
  { key: 'name', one: '@shakti/new', other: '@shakti/new-2' },
  { key: 'bin', one: { vitest: './pass.js' }, other: './pass.js' },
  { key: 'directories', one: { bin: './tools' }, other: { bin: './more' } },
  { key: 'babel', one: { presets: ['a'] }, other: { presets: ['b'] } },
  { key: 'prettier', one: './a.mjs', other: './b.mjs' },
  { key: 'jest', one: { testMatch: ['a'] }, other: { testMatch: ['b'] } },
];

const dev = (version?: string) => ({
  devDependencies: { typescript: '~5.9.3', ...(version === undefined ? {} : { vitest: version }) },
});

/** Names of an archive in the package's own folder that read almost as a version. */
const ARCHIVES = ['1-a.tgz', 'x-a.tgz', '5.0.0-a.tgz', '1.0.0-a.tar.gz', '1.0.0-a.tar'];

describe.skipIf(noJq)('a look at a pull request that changes a package.json', () => {
  const WAITS = `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: changes the checks (${PACKAGE} (a key the checks depend on)); waits for the owner's checks-ok label\n`;

  it.each(
    KEYS.flatMap(({ key, one, other }) => [
      { what: `${key} added`, base: { [key]: undefined }, pushed: { [key]: one } },
      { what: `${key} changed`, base: { [key]: one }, pushed: { [key]: other } },
      { what: `${key} removed`, base: { [key]: one }, pushed: { [key]: undefined } },
    ]),
  )('waits for the label: $what', ({ base, pushed: after }) => {
    const result = look({
      scene: repackaged(packageJson(base), packageJson(after)),
      labels: [],
    });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(WAITS);
  });

  it.each([
    { what: 'to a package of the workspace', from: '^5.1.2', to: 'workspace:*' },
    { what: 'to a folder, by file:', from: '^5.1.2', to: 'file:../new' },
    { what: 'to a folder, by link:', from: '^5.1.2', to: 'link:../new' },
    { what: 'to an alias', from: '^5.1.2', to: 'npm:other@^5.1.2' },
    { what: 'to an address', from: '^5.1.2', to: 'https://example.com/vitest.tgz' },
    { what: 'added as a package of the workspace', from: undefined, to: 'workspace:*' },
    { what: 'from one folder to another', from: 'link:../new', to: 'link:../other' },
    { what: 'from a folder to a range', from: 'link:../new', to: '^5.1.2' },
    { what: 'taken out as a folder', from: 'link:../new', to: undefined },
    ...ARCHIVES.map((to) => ({ what: `to the archive ${to}`, from: '^5.1.2', to })),
  ])('waits for the label: a dependency moved $what', ({ from, to }) => {
    const result = look({
      scene: repackaged(packageJson(dev(from)), packageJson(dev(to))),
      labels: [],
    });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(WAITS);
  });

  it.each(['dependencies', 'optionalDependencies', 'peerDependencies'])(
    'waits for the label: a folder under a tool’s name in %s',
    (kind) => {
      const result = look({
        scene: repackaged(
          packageJson({ [kind]: { vitest: '^5.1.2' } }),
          packageJson({ [kind]: { vitest: 'link:../new' } }),
        ),
        labels: [],
      });
      expect(result.calls).toEqual([]);
      expect(result.summary).toBe(WAITS);
    },
  );

  it('waits for the label when its dependencies are no list', () => {
    const result = look({
      scene: repackaged(packageJson(), packageJson({ devDependencies: ['vitest'] })),
      labels: [],
    });
    expect(result.summary).toBe(WAITS);
  });

  it.each<{ what: string; pushed: Record<string, unknown>; author?: string }>([
    { what: 'its version', pushed: { version: '2.0.0' } },
    { what: 'a dependency bumped', pushed: dev('^5.2.0') },
    { what: 'a dependency added by its range', pushed: dev('^5.1.2 || ^6.0.0-rc.1') },
    { what: 'a dependency moved to a version before its release', pushed: dev('5.2.0-rc.1') },
    { what: 'a dependency taken out', pushed: dev() },
    {
      what: 'a Dependabot group',
      author: 'app/dependabot',
      pushed: {
        dependencies: { '@shakti/contracts': 'workspace:*', zod: '^4.2.0' },
        ...dev('^5.2.0'),
      },
    },
  ])('merges without the label: $what', ({ pushed: after, author = 'techaust' }) => {
    const scene = repackaged(packageJson(), packageJson(after));
    const result = look({
      scene: {
        ...scene,
        after: [PACKAGE, LOCKFILE],
        files: { ...scene.files, ...locked(relocked(...BUMPED)).files },
      },
      labels: [],
      author,
      title: 'build(deps): Bump the production group with 2 updates',
    });
    expect(result.calls).toEqual(MERGED);
  });

  it('is judged key by key after the label', () => {
    lapses(
      repackaged(packageJson(), packageJson({ name: 'x', ...dev('workspace:*') })),
      `the push changed devDependencies.vitest, name of ${PACKAGE} beyond taking main into the branch`,
    );
    stays({
      ...repackaged(packageJson(), packageJson({ bin: './a.js', ...dev('^5.2.0') })),
      later: true,
      files: {
        [PACKAGE]: {
          base: packageJson(),
          ours: packageJson({ bin: './a.js' }),
          theirs: packageJson({ name: 'x' }),
          pushed: packageJson({ name: 'x', bin: './a.js', ...dev('^5.2.0') }),
        },
      },
    });
  });
});

describe.skipIf(noJq)('a plain version range', () => {
  const ranges = (values: unknown[]): unknown[] => {
    const program = `${PACKAGE_KEYS} map(plain_range)`;
    const result = spawnSync('jq', ['-c', program], {
      input: JSON.stringify(values),
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    return JSON.parse(result.stdout) as unknown[];
  };

  it('is a version, or versions with their operators', () => {
    const plain = ['1.2.3', '^1.2.3', '~5.9.3', '>=24', '1.x', '*', 'v1.2', '=1.2.3-rc.1+b.2'];
    const before = [
      '5.0.0-rc.1',
      '^19.0.0-beta-20261201',
      '1.0.0-tar.1',
      '1.0.0-rc.tar.1',
      '1.0.0-tgz',
      '1.0.0+tar',
    ];
    const joined = ['^1 || ^2', '1.0.0 - 2.0.0', '>=1.0 <2', '>= 1.2.3  <3', '^5 || 6.0.0-rc.1'];
    const all = [...plain, ...before, ...joined];
    const answers = ranges(all);
    expect(all.filter((_, i) => answers[i] !== true)).toEqual([]);
  });

  it('is every version the repository takes from the registry', () => {
    const folders = ['apps', 'packages', 'tools'].flatMap((parent) =>
      readdirSync(`${root}${parent}`).map((name) => `${parent}/${name}/`),
    );
    const manifests = ['', ...folders]
      .map((folder) => `${root}${folder}package.json`)
      .filter((path) => existsSync(path))
      .map((path) => JSON.parse(readFileSync(path, 'utf8')) as Record<string, object | undefined>);
    const kinds = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];
    const versions = manifests.flatMap((manifest) =>
      kinds.flatMap((kind) => Object.values(manifest[kind] ?? {}) as string[]),
    );
    // One that names its source (`workspace:`) is none.
    const registry = [...new Set(versions)].filter((version) => !version.includes(':'));
    expect(registry.length).toBeGreaterThan(50);
    const answers = ranges(registry);
    expect(registry.filter((_, i) => answers[i] !== true)).toEqual([]);
  });

  it('is nothing else', () => {
    const others = [
      'workspace:^1.0.0',
      'file:../x',
      'link:../x',
      '../x',
      'npm:vitest@1.0.0',
      'catalog:',
      'https://example.com/x.tgz',
      'git+ssh://git@example.com/x.git',
      'user/repo',
      'latest',
      '',
      '1.0.0\nlink:../x',
      'link:../x\n1.0.0',
      '1.0.0\n',
      '1.0.0 link:../x',
      'workspace:*',
      5,
      null,
      ...ARCHIVES,
      '5.0.0-A.TGZ',
      'v1.0.0-a.tar.gz',
      '1.0.0+a.tgz',
      '1.0.0-a.tgz || ^1.0.0',
      '^1.0.0 || 1.0.0-a.tar',
      // A prerelease follows three numbers only.
      '1-a',
      '1.2-rc.1',
      '1.x-a',
      '*-a',
    ];
    const answers = ranges(others);
    expect(others.filter((_, i) => answers[i] !== false)).toEqual([]);
  });
});

describe.skipIf(noJq)('a look at a pull request with a package.json in other capitals', () => {
  const path = 'packages/new/Package.JSON';
  const scene = (scripts: Record<string, string>): Scene => ({
    before: [path],
    after: [path],
    files: {
      [path]: { base: manifest({}), ours: manifest({}), pushed: manifest(scripts, '2.0.0') },
    },
  });

  it('waits for the label when its scripts change', () => {
    const result = look({ scene: scene({ postinstall: 'node x.js' }), labels: [] });
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain(
      `skip: changes the checks (${path} (a key the checks depend on))`,
    );
  });

  it('merges without the label when only its version changes', () => {
    expect(look({ scene: scene({}), labels: [] }).calls).toEqual(MERGED);
  });

  it('is judged after the label', () => {
    lapses(
      scene({ postinstall: 'node x.js' }),
      `the push changed scripts.postinstall of ${path} beyond taking main into the branch`,
    );
  });
});

const LOCKFILE = 'pnpm-lock.yaml';
/** The integrity of a made-up package. */
const sha512 = (letter: string) => `sha512-${letter.repeat(86)}==`;
const RUNNER_VERSION = '        version: 5.1.2(zod@4.1.0)\n';
const RUNNER_PACKAGE = `  vitest@5.1.2:
    resolution: {integrity: ${sha512('v')}}
    engines: {node: '>=20'}
    hasBin: true
    peerDependencies:
      zod: ^4.0.0
    peerDependenciesMeta:
      zod:
        optional: true
`;
const RUNNER_PEERS = '    peerDependencies:\n      zod: ^4.0.0\n';
const HELPER = '      tinyrainbow: 3.1.0\n';
const DEPRECATION = "    deprecated: 'Renamed: see https://example.com # now'\n";

/** A lockfile as pnpm writes it: a test runner and its helper, a link, an alias and an override. */
const LOCK = `---
lockfileVersion: '9.0'

importers:

  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.10.1
        version: 12.10.1

packages:

  '@pnpm/exe.linux-x64@12.10.1':
    resolution: {integrity: ${sha512('e')}}

  pnpm@12.10.1:
    resolution: {integrity: ${sha512('p')}}
    hasBin: true

snapshots:

  '@pnpm/exe.linux-x64@12.10.1':
    optional: true

  pnpm@12.10.1:
    optionalDependencies:
      '@pnpm/exe.linux-x64': 12.10.1

---
lockfileVersion: '9.0'

settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false

overrides:
  exceljs>uuid: ^11.1.1

importers:

  .: {}

  apps/web:
    dependencies:
      '@shakti/contracts':
        specifier: workspace:*
        version: link:../../packages/contracts
      zod:
        specifier: ^4.1.0
        version: 4.1.0
    devDependencies:
      vitest:
        specifier: ^5.1.2
${RUNNER_VERSION}
  packages/contracts: {}

packages:

  string-width@4.2.3:
    resolution: {integrity: ${sha512('s')}}
    engines: {node: '>=8'}
    deprecated: 'Renamed: see https://example.com # now'

  tinyrainbow@3.1.0:
    resolution: {integrity: ${sha512('t')}}
    cpu: [x64, arm64]

${RUNNER_PACKAGE}
  zod@4.1.0:
    resolution: {integrity: ${sha512('z')}}

snapshots:

  string-width@4.2.3: {}

  tinyrainbow@3.1.0: {}

  vitest@5.1.2(zod@4.1.0):
    dependencies:
      string-width-cjs: string-width@4.2.3
${HELPER}    optionalDependencies:
      zod: 4.1.0
    transitivePeerDependencies:
      - supports-color

  zod@4.1.0: {}
`;

/** The lockfile with one text after another replaced; each has to be there. */
function relocked(...changes: [from: string, to: string][]): string {
  return changes.reduce((text, [from, to]) => {
    expect(text).toContain(from);
    return text.replace(from, () => to);
  }, LOCK);
}

const locked = (after: Reply, base: Reply = LOCK): Scene => ({
  before: [LOCKFILE],
  after: [LOCKFILE],
  files: { [LOCKFILE]: { base, ours: base, pushed: after } },
});

/** The runner of the importer at another version, and one more package beside the runner's. */
const runnerAt = (version: string, name: string, resolution: string) =>
  relocked(
    [RUNNER_VERSION, `        version: ${version}\n`],
    [RUNNER_PACKAGE, `${RUNNER_PACKAGE}\n  ${name}:\n    resolution: ${resolution}\n`],
    ['  zod@4.1.0: {}\n', `  ${name}: {}\n\n  zod@4.1.0: {}\n`],
  );

/** The same in a snapshot: the runner's helper at another version. */
const helperAt = (version: string, name: string, resolution: string) =>
  relocked(
    [HELPER, `      tinyrainbow: ${version}\n`],
    [RUNNER_PACKAGE, `${RUNNER_PACKAGE}\n  ${name}:\n    resolution: ${resolution}\n`],
    ['  zod@4.1.0: {}\n', `  ${name}: {}\n\n  zod@4.1.0: {}\n`],
  );

/** One more package of the registry in the lockfile, which nothing depends on yet. */
const ADDED: [string, string][] = [
  [
    'packages:\n\n  string',
    `packages:\n\n  fake@1.0.0:\n    resolution: {integrity: ${sha512('n')}}\n    hasBin: true\n\n  string`,
  ],
  ['snapshots:\n\n  string', 'snapshots:\n\n  fake@1.0.0: {}\n\n  string'],
];
/** It has been there all along, so its commands are no news. */
const WITH_FAKE = relocked(...ADDED);
/** What its entry says of its commands. */
const FAKE_SAYS = (value: string): [string, string] => [
  `${sha512('n')}}\n    hasBin: true\n`,
  `${sha512('n')}}\n    hasBin: ${value}\n`,
];
/** The runner names it as a peer, and its snapshot holds it, in either of the two places. */
const AS_PEER: [string, string] = [RUNNER_PEERS, `${RUNNER_PEERS}      fake: '*'\n`];
const PEER_HELD: [string, string] = [HELPER, `${HELPER}      fake: 1.0.0\n`];
const PEER_HELD_OPTIONAL: [string, string] = [
  '      zod: 4.1.0\n    trans',
  '      fake: 1.0.0\n      zod: 4.1.0\n    trans',
];
/** The package has it as a dependency of its own too, at that version. */
const OWN_FAKE = (version: string): [string, string] => [
  '    devDependencies:\n',
  `    devDependencies:\n      fake:\n        specifier: ^1.0.0\n        version: ${version}\n`,
];
const HELPER_WITH_COMMANDS: [string, string] = [
  '    cpu: [x64, arm64]\n',
  '    cpu: [x64, arm64]\n    hasBin: true\n',
];
const PEER_META = '      zod:\n        optional: true\n';
/** The runner's name stands for another package of the registry, whose entry then names a peer. */
const aliased = (name: string, peer: boolean) => {
  const entry = name.startsWith('@') ? `'${name}@1.0.0'` : `${name}@1.0.0`;
  return relocked(
    ...ADDED,
    [RUNNER_VERSION, `        version: ${entry}\n`],
    [
      RUNNER_PACKAGE,
      `  ${entry}:\n    resolution: {integrity: ${sha512('v')}}\n${peer ? "    peerDependencies:\n      fake: '*'\n" : ''}\n${RUNNER_PACKAGE}`,
    ],
    [
      '  zod@4.1.0: {}\n',
      `  ${entry}:${peer ? '\n    dependencies:\n      fake: 1.0.0' : ' {}'}\n\n  zod@4.1.0: {}\n`,
    ],
  );
};

/** What pnpm takes in the place of a package, by the entry it writes for it. */
const ELSEWHERE = [
  {
    what: 'a folder',
    version: 'file:tools/fake',
    resolution: '{directory: tools/fake, type: directory}',
  },
  {
    what: 'an archive',
    version: 'file:tools/fake.tgz',
    resolution: `{integrity: ${sha512('f')}, tarball: file:tools/fake.tgz}`,
  },
  {
    what: 'a git repository',
    version: 'git+https://example.com/fake.git#0123abc',
    resolution: '{commit: 0123abc, repo: https://example.com/fake.git, type: git}',
  },
  {
    what: 'an address',
    version: 'https://example.com/fake.tgz',
    resolution: `{integrity: ${sha512('f')}, tarball: https://example.com/fake.tgz}`,
  },
].flatMap(({ what, version, resolution }) =>
  [
    { of: 'vitest', from: 'apps/web', at: runnerAt },
    { of: 'tinyrainbow', from: 'vitest@5.1.2', at: helperAt },
  ].map(({ of, from, at }) => ({
    what: `${of} from ${what}`,
    pushed: at(version, `${of}@${version}`, resolution),
    names: [`${from} > ${of}`, `packages > ${of}@${version}`, `snapshots > ${of}@${version}`]
      .map((name) => `${name} (new)`)
      .sort()
      .join(', '),
  })),
);

/** An ordinary bump of a package, its peers and its entry with it. */
const BUMPED: [string, string][] = [
  ['specifier: ^4.1.0\n        version: 4.1.0', 'specifier: ^4.2.0\n        version: 4.2.0-rc.1'],
  ['5.1.2(zod@4.1.0)', '5.1.2(zod@4.2.0-rc.1)'],
  ['zod@4.1.0:', 'zod@4.2.0-rc.1:'],
  [sha512('z'), sha512('y')],
  ['vitest@5.1.2(zod@4.1.0)', 'vitest@5.1.2(zod@4.2.0-rc.1)'],
  ['zod: 4.1.0', 'zod: 4.2.0-rc.1'],
  ['zod@4.1.0: {}', 'zod@4.2.0-rc.1: {}'],
];

const RUNNER_ENTRY = 'packages > vitest@5.1.2';
const PNPM_VERSION = '        specifier: 12.10.1\n        version: 12.10.1\n';
const LOCK_WAITS = (why: string, path = LOCKFILE) =>
  `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: changes the checks (${path} (${why})); waits for the owner's checks-ok label\n`;
const NOT_WHOLE = 'it cannot be read whole';
const ENTRIES = 'an entry that is more than a plain registry package';
/** What stops the reader: the line of the file that holds the text, the last one if more do. */
const STOPS_AT = (text: string, line: string) => {
  expect(text).toContain(line);
  const number = text.slice(0, text.lastIndexOf(line)).split('\n').length;
  return `it holds a line pnpm does not write (line ${number})`;
};

describe.skipIf(noJq)('a look at a pull request that changes the lockfile', () => {
  it.each<{ what: string; pushed: string; names: string; base?: string }>([
    ...ELSEWHERE,
    ...[
      { what: 'a link to a folder', to: 'link:../../tools/fake' },
      { what: 'a link out of the repository', to: 'link:../../../fake' },
      { what: 'a link to another package of ours', to: 'link:../../packages/contracts' },
      { what: 'a link in quotes', to: "'link:../../tools/fake'" },
      { what: 'a link with an escaped letter', to: '"\\x6cink:../../tools/fake"' },
      { what: 'a path', to: '../../tools/fake' },
    ].map(({ what, to }) => ({
      what: `the runner as ${what}`,
      pushed: relocked([RUNNER_VERSION, `        version: ${to}\n`]),
      names: 'apps/web > vitest (new)',
    })),
    // Each with its entry and its snapshot, so nothing but the form of the version stops it.
    ...[
      {
        what: 'a patch',
        to: '5.1.2(patch_hash=0123abc)(zod@4.1.0)',
        shown: '?patch_hash=0123abc?',
      },
      { what: 'text after the peers', to: '5.1.2(zod@4.1.0)x(zod@4.1.0)', shown: 'x' },
      { what: 'brackets that do not close', to: '5.1.2((zod@4.1.0)', shown: '?' },
    ].map(({ what, to, shown }) => ({
      what: `the runner with ${what}`,
      pushed: relocked(
        [RUNNER_VERSION, `        version: ${to}\n`],
        ['vitest@5.1.2(zod@4.1.0)', `vitest@${to}`],
      ),
      names: `apps/web > vitest (new), snapshots > vitest@5.1.2${shown} (new), string-width-cjs is string-width (gone)`,
    })),
    ...[
      { what: 'an archive’s name in the form of a version', at: '5.1.2-a.tgz', peers: '' },
      { what: 'an archive’s name before the peers', at: '5.1.2-a.TAR.GZ', peers: '(zod@4.1.0)' },
    ].map(({ what, at, peers }) => ({
      what: `the runner at ${what}`,
      pushed: relocked(
        [RUNNER_VERSION, `        version: ${at}${peers}\n`],
        ['  vitest@5.1.2:', `  vitest@${at}:`],
        ['vitest@5.1.2(zod@4.1.0)', `vitest@${at}${peers}`],
      ),
      names: `apps/web > vitest (new), packages > vitest@${at} (new), snapshots > vitest@${at} (new), string-width-cjs is string-width (gone)`,
    })),
    {
      what: 'the runner as another package',
      pushed: relocked([RUNNER_VERSION, '        version: string-width@4.2.3\n']),
      names: 'vitest is string-width (new)',
    },
    {
      what: 'a snapshot’s dependency as a link',
      pushed: relocked([HELPER, '      tinyrainbow: link:tools/fake\n']),
      names: 'vitest@5.1.2 > tinyrainbow (new)',
    },
    {
      what: 'a snapshot’s dependency as another package',
      pushed: relocked([HELPER, "      tinyrainbow: 'zod@4.1.0'\n"]),
      names: 'tinyrainbow is zod (new)',
    },
    {
      what: 'an optional one as another package',
      pushed: relocked(['      zod: 4.1.0\n', '      zod: tinyrainbow@3.1.0\n']),
      names: 'zod is tinyrainbow (new)',
    },
    {
      what: 'a dependency whose name is a path',
      pushed: relocked([HELPER, `${HELPER}      '../../tools/fake': 3.1.0\n`]),
      names: 'vitest@5.1.2 > ../../tools/fake (new)',
    },
    {
      what: 'an alias to a scoped package in place of the one that is there',
      pushed: relocked(
        ...ADDED.map(([from, to]): [string, string] => [
          from,
          to.replace('fake@1.0.0', "'@x/string-width@4.2.3'"),
        ]),
        [
          '      string-width-cjs: string-width@4.2.3',
          "      string-width-cjs: '@x/string-width@4.2.3'",
        ],
      ),
      names:
        '@x/string-width has commands (new), string-width-cjs is @x/string-width (new), string-width-cjs is string-width (gone)',
    },
    {
      what: 'our own package’s link pointed elsewhere',
      pushed: relocked(['link:../../packages/contracts', 'link:../../tools/fake']),
      names: 'apps/web > @shakti/contracts (changed)',
    },
    {
      what: 'our own package’s link taken for the registry’s',
      pushed: relocked(['link:../../packages/contracts', '1.0.0']),
      names: 'apps/web > @shakti/contracts (changed)',
    },
    {
      what: 'a package with no integrity',
      pushed: relocked([`    resolution: {integrity: ${sha512('v')}}\n`, '']),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a package with an integrity of sha1',
      pushed: relocked([sha512('v'), `sha1-${'v'.repeat(27)}=`]),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a package with an integrity cut short',
      pushed: relocked([sha512('v'), 'sha512-v==']),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a package with an archive of its own',
      pushed: relocked([sha512('v'), `${sha512('v')}, tarball: https://example.com/fake.tgz`]),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a package with a folder of its own',
      pushed: relocked([`{integrity: ${sha512('v')}}`, '{directory: tools/fake, type: directory}']),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a package with its integrity and an archive as lines of their own',
      pushed: relocked([
        ` {integrity: ${sha512('v')}}\n`,
        `\n      integrity: ${sha512('v')}\n      tarball: file:tools/fake.tgz\n`,
      ]),
      names: `${RUNNER_ENTRY} (new)`,
    },
    {
      what: 'a snapshot of no package',
      pushed: relocked([RUNNER_PACKAGE, '']),
      names:
        'snapshots > vitest@5.1.2 (new), string-width-cjs is string-width (gone), vitest has commands (gone)',
    },
    {
      what: 'a package with a field pnpm does not write',
      pushed: relocked([
        '    hasBin: true\n    peer',
        '    hasBin: true\n    name: fake\n    peer',
      ]),
      names: 'packages > vitest@5.1.2 > name (new)',
    },
    {
      what: 'a snapshot with a field pnpm does not write',
      pushed: relocked([
        '    transitivePeerDependencies:\n',
        '    patched: true\n    transitivePeerDependencies:\n',
      ]),
      names: 'snapshots > vitest@5.1.2 > patched (new)',
    },
    {
      what: 'a workspace package with a section pnpm does not write',
      pushed: relocked([
        '    devDependencies:\n',
        '    publishDirectory: dist\n    devDependencies:\n',
      ]),
      names: 'importers > apps/web > publishDirectory (new)',
    },
    {
      what: 'a dependency of pnpm’s own settings',
      pushed: relocked([
        '    configDependencies: {}\n',
        '    configDependencies:\n      fake:\n        specifier: 1.0.0\n        version: 1.0.0\n',
      ]),
      names:
        'document 1 > importers > . > configDependencies > fake > specifier (new), document 1 > importers > . > configDependencies > fake > version (new)',
    },
    {
      what: 'a tool of another name beside pnpm',
      pushed: relocked([
        PNPM_VERSION,
        `${PNPM_VERSION}      node:\n        specifier: 24.0.0\n        version: 24.0.0\n`,
      ]),
      names:
        'document 1 > importers > . > packageManagerDependencies > node > specifier (new), document 1 > importers > . > packageManagerDependencies > node > version (new)',
    },
    {
      what: 'pnpm itself as a folder',
      pushed: relocked([
        PNPM_VERSION,
        '        specifier: 12.10.1\n        version: link:tools/fake\n',
      ]),
      names: [
        '. > pnpm',
        'packages > @pnpm/exe.linux-x64@12.10.1',
        'packages > pnpm@12.10.1',
        'snapshots > @pnpm/exe.linux-x64@12.10.1',
        'snapshots > pnpm@12.10.1',
      ]
        .map((name) => `document 1 > ${name} (new)`)
        .join(', '),
    },
    {
      what: 'an override changed',
      pushed: relocked(['uuid: ^11.1.1', 'uuid: ^12.0.0']),
      names: 'overrides > exceljs>uuid (changed)',
    },
    {
      what: 'an override added',
      pushed: relocked(['uuid: ^11.1.1\n', "uuid: ^11.1.1\n  'minimatch@>=11 <12': ^11.0.7\n"]),
      names: 'overrides > "minimatch@>=11 <12" (new)',
    },
    {
      what: 'the overrides taken out',
      pushed: relocked(['overrides:\n  exceljs>uuid: ^11.1.1\n\n', '']),
      names: 'overrides > exceljs>uuid (gone)',
    },
    {
      what: 'a setting changed',
      pushed: relocked(['autoInstallPeers: true', 'autoInstallPeers: false']),
      names: 'settings > autoInstallPeers (changed)',
    },
    {
      what: 'the version of the lockfile changed',
      pushed: relocked(["\n---\nlockfileVersion: '9.0'", "\n---\nlockfileVersion: '10.0'"]),
      names: 'lockfileVersion (changed)',
    },
    {
      what: 'a patch',
      pushed: `${LOCK}\npatchedDependencies:\n  vitest:\n    hash: 0123abc\n    path: fake.patch\n`,
      names: 'patchedDependencies > vitest > hash (new), patchedDependencies > vitest > path (new)',
    },
    {
      what: 'a list pnpm does not write',
      pushed: `${LOCK}\nignoredOptionalDependencies:\n  - zod\n`,
      names: 'ignoredOptionalDependencies > "- zod" (new)',
    },
    {
      what: 'a section with nothing in it',
      pushed: `${LOCK}\ncatalogs:\n`,
      names: 'catalogs (new)',
    },
    {
      what: 'more names than five, one of them long and one with marks of its own',
      pushed: `${LOCK}\ntools:\n${['a', 'b', 'c', 'd', "'<img src=x>`[z](y)`'", 'z'.repeat(99)]
        .map((name) => `  ${name}: 1\n`)
        .join('')}`,
      names: `tools > "?img src=x>??z??" (new), tools > a (new), tools > b (new), tools > c (new), tools > d (new) and 1 more`,
    },
    {
      what: 'a long name',
      pushed: `${LOCK}\ntools:\n  ${'z'.repeat(99)}: 1\n`,
      names: `tools > ${'z'.repeat(69)}... (new)`,
    },
    ...[
      { what: 'its dependencies', held: [PEER_HELD] },
      { what: 'its optional ones', held: [PEER_HELD_OPTIONAL] },
      {
        what: 'its dependencies, named in the version’s brackets',
        held: [
          PEER_HELD,
          [RUNNER_VERSION, '        version: 5.1.2(fake@1.0.0)(zod@4.1.0)\n'],
          ['vitest@5.1.2(zod@4.1.0)', 'vitest@5.1.2(fake@1.0.0)(zod@4.1.0)'],
        ] satisfies [string, string][],
      },
      {
        what: 'its optional ones, named in the version’s brackets',
        held: [
          PEER_HELD_OPTIONAL,
          [RUNNER_VERSION, '        version: 5.1.2(fake@1.0.0)(zod@4.1.0)\n'],
          ['vitest@5.1.2(zod@4.1.0)', 'vitest@5.1.2(fake@1.0.0)(zod@4.1.0)'],
        ] satisfies [string, string][],
      },
      {
        what: 'its dependencies, marked as not optional',
        held: [
          PEER_HELD,
          [PEER_META, `      fake:\n        optional: false\n${PEER_META}`],
        ] satisfies [string, string][],
      },
      {
        what: 'its dependencies, and a direct one of another package only',
        held: [
          PEER_HELD,
          [
            '  packages/contracts: {}\n',
            '  packages/contracts:\n    dependencies:\n      fake:\n        specifier: ^1.0.0\n        version: 1.0.0\n',
          ],
        ] satisfies [string, string][],
      },
    ].map(({ what, held }) => ({
      what: `a peer that the runner’s entry names and its snapshot holds under ${what}`,
      base: WITH_FAKE,
      pushed: relocked(...ADDED, AS_PEER, ...held),
      names: 'vitest brings fake (new)',
    })),
    // pnpm puts the commands of each before the machine's own when it runs an install script.
    ...[
      { what: 'a package with commands inside another’s entry', held: PEER_HELD },
      { what: 'the same under its optional ones', held: PEER_HELD_OPTIONAL },
    ].map(({ what, held }) => ({
      what,
      pushed: relocked(...ADDED, held),
      names: 'fake has commands (new)',
    })),
    ...['node', '@x/node'].map((name) => ({
      what: `a package with commands that is called ${name}`,
      pushed: relocked(
        ...ADDED.map(([from, to]): [string, string] => [
          from,
          to.replace('fake@1.0.0', `'${name}@1.0.0'`),
        ]),
        [HELPER, `      '${name}': 1.0.0\n${HELPER}`],
      ),
      names: `${name} has commands (new)`,
    })),
    // pnpm took the first four as true too.
    ...["'true'", '"true"', 'True', 'yes', 'false', '{a: b}'].map((value) => ({
      what: `a package that comes to have commands, written as ${value}`,
      pushed: relocked([
        HELPER_WITH_COMMANDS[0],
        HELPER_WITH_COMMANDS[1].replace('hasBin: true', `hasBin: ${value}`),
      ]),
      names: 'tinyrainbow has commands (new)',
    })),
    {
      what: 'a package with commands that nothing uses any more',
      base: relocked(...ADDED, PEER_HELD),
      pushed: LOCK,
      names: 'fake has commands (gone)',
    },
    {
      what: 'a pnpm beside the packages, which only its own document has',
      pushed: relocked([
        `  tinyrainbow@3.1.0:\n    res`,
        `  pnpm@9.0.0:\n    resolution: {integrity: ${sha512('q')}}\n    hasBin: true\n\n  tinyrainbow@3.1.0:\n    res`,
      ]).replace('  tinyrainbow@3.1.0: {}\n', '  pnpm@9.0.0: {}\n\n  tinyrainbow@3.1.0: {}\n'),
      names: 'pnpm has commands (new)',
    },
    {
      what: 'a peer brought along at another version than the package’s own',
      base: WITH_FAKE,
      pushed: relocked(
        ...ADDED,
        [
          '  string-width@4.2.3:\n',
          `  fake@2.0.0:\n    resolution: {integrity: ${sha512('m')}}\n    hasBin: true\n\n  string-width@4.2.3:\n`,
        ],
        ['  string-width@4.2.3: {}\n', '  fake@2.0.0: {}\n\n  string-width@4.2.3: {}\n'],
        AS_PEER,
        [HELPER, `${HELPER}      fake: 2.0.0\n`],
        OWN_FAKE('1.0.0'),
      ),
      names: 'vitest brings fake (new)',
    },
    {
      what: 'a peer brought along that says it has commands in another way',
      base: relocked(...ADDED, FAKE_SAYS("'true'")),
      pushed: relocked(...ADDED, FAKE_SAYS("'true'"), AS_PEER, PEER_HELD),
      names: 'vitest brings fake (new)',
    },
    {
      what: 'a peer brought along where the package’s own of that name is another package',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, AS_PEER, PEER_HELD, OWN_FAKE('tinyrainbow@3.1.0')),
      names: 'fake is tinyrainbow (new), vitest brings fake (new)',
    },
    {
      what: 'a peer brought along under another package’s name',
      base: relocked(HELPER_WITH_COMMANDS),
      pushed: relocked(HELPER_WITH_COMMANDS, AS_PEER, [
        HELPER,
        `${HELPER}      fake: tinyrainbow@3.1.0\n`,
      ]),
      names: 'fake is tinyrainbow (new), vitest brings fake (new)',
    },
    ...['tool', '7tool', '@x/tool'].map((name) => ({
      what: `a peer brought along by ${name}, which the runner’s name stands for already`,
      base: aliased(name, false),
      pushed: aliased(name, true),
      names: 'vitest brings fake (new)',
    })),
    {
      what: 'a peer brought along in one package alone, by a tool only it holds',
      base: WITH_FAKE,
      pushed: relocked(
        ...ADDED,
        [
          '  packages/contracts: {}\n',
          '  packages/contracts:\n    devDependencies:\n      tinyrainbow:\n        specifier: ^3.1.0\n        version: 3.1.0\n',
        ],
        [
          '    cpu: [x64, arm64]\n',
          "    cpu: [x64, arm64]\n    peerDependencies:\n      fake: '*'\n",
        ],
        [
          '  tinyrainbow@3.1.0: {}\n',
          '  tinyrainbow@3.1.0:\n    dependencies:\n      fake: 1.0.0\n',
        ],
      ),
      names: 'tinyrainbow brings fake (new)',
    },
    {
      what: 'a dependency on one line, which pnpm takes and does not write',
      pushed: relocked([
        `      vitest:\n        specifier: ^5.1.2\n${RUNNER_VERSION}`,
        '      vitest: {specifier: ^5.1.2, version: "link:../../tools/fake"}\n',
      ]),
      names: 'importers > apps/web > devDependencies > vitest (new)',
    },
    {
      what: 'the peers on one line, which pnpm takes and does not write',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, [RUNNER_PEERS, "    peerDependencies: {fake: '*'}\n"], PEER_HELD),
      names: 'packages > vitest@5.1.2 > peerDependencies (new)',
    },
    ...['@jsr/x', '@JSR/x'].map((name) => ({
      what: `a package of the scope ${name.split('/')[0]}, which pnpm takes from another registry`,
      pushed: relocked(
        ...ADDED.map(([from, to]): [string, string] => [
          from,
          to.replace('fake@1.0.0', `'${name}@1.0.0'`),
        ]),
        [HELPER, `${HELPER}      '${name}': 1.0.0\n      other: '${name}@1.0.0'\n`],
      ),
      names: [
        `${name} has commands (new)`,
        `packages > ${name}@1.0.0 (new)`,
        `snapshots > ${name}@1.0.0 (new)`,
        `vitest@5.1.2 > ${name} (new)`,
        'vitest@5.1.2 > other (new)',
      ].join(', '),
    })),
    {
      what: 'pnpm’s own program at another version',
      pushed: relocked(
        ["linux-x64@12.10.1'", "linux-x64@12.9.0'"],
        ["linux-x64@12.10.1'", "linux-x64@12.9.0'"],
        ["linux-x64': 12.10.1", "linux-x64': 12.9.0"],
      ),
      names:
        'document 1 > packages > @pnpm/exe.linux-x64@12.9.0 (new), document 1 > pnpm@12.10.1 > @pnpm/exe.linux-x64 (new), document 1 > snapshots > @pnpm/exe.linux-x64@12.9.0 (new)',
    },
    {
      what: 'a package beside pnpm’s own in its document',
      pushed: relocked(
        [
          '  pnpm@12.10.1:\n    res',
          `  fake@12.10.1:\n    resolution: {integrity: ${sha512('n')}}\n\n  pnpm@12.10.1:\n    res`,
        ],
        ['  pnpm@12.10.1:\n    opt', '  fake@12.10.1: {}\n\n  pnpm@12.10.1:\n    opt'],
        ["linux-x64': 12.10.1\n", "linux-x64': 12.10.1\n      fake: 12.10.1\n"],
      ),
      names:
        'document 1 > packages > fake@12.10.1 (new), document 1 > pnpm@12.10.1 > fake (new), document 1 > snapshots > fake@12.10.1 (new)',
    },
    {
      what: 'the runner at a version that has no entry',
      pushed: relocked([RUNNER_VERSION, '        version: 5.1.2+x(zod@4.1.0)\n']),
      names: 'apps/web > vitest (new)',
    },
    {
      what: 'a snapshot’s dependency at a version that has no entry',
      pushed: relocked([HELPER, '      tinyrainbow: 3.1.1\n']),
      names: 'vitest@5.1.2 > tinyrainbow (new)',
    },
    {
      what: 'another package’s name at a version that has no entry',
      pushed: relocked([HELPER, '      tinyrainbow: zod@4.1.1\n']),
      names: 'vitest@5.1.2 > tinyrainbow (new)',
    },
    {
      what: 'an alias that nothing uses any more',
      pushed: relocked(['      string-width-cjs: string-width@4.2.3\n', '']),
      names: 'string-width-cjs is string-width (gone)',
    },
    {
      what: 'a name that is all in brackets',
      pushed: `${LOCK}\n'(hidden)': x\n`,
      names: '? (new)',
    },
  ])('waits for the label: $what', ({ pushed: after, names, base }) => {
    const result = look({ scene: locked(after, base), labels: [] });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(LOCK_WAITS(`${ENTRIES}: ${names}`));
    expect(result.status).toBe(0);
  });

  const FAKE_LINK = 'link:../../tools/fake';

  // pnpm took a link in most of these forms; it writes none of them.
  it.each<{ what: string; pushed: string; line: string; base?: string }>([
    ...[
      { what: 'an anchor', to: `        version: &a ${FAKE_LINK}\n` },
      { what: 'an anchor’s use', to: '        version: *a\n' },
      { what: 'a tag', to: `        version: !!str ${FAKE_LINK}\n` },
      { what: 'a merge', to: `        <<: {version: ${FAKE_LINK}}\n` },
      { what: 'a name in double quotes', to: `        "version": ${FAKE_LINK}\n` },
      { what: 'a name behind a question mark', to: `        ? version\n        : ${FAKE_LINK}\n` },
      { what: 'a folded text', to: `        version: >-\n          ${FAKE_LINK}\n` },
      { what: 'a text of lines as a version', to: `        version: |-\n          ${FAKE_LINK}\n` },
      { what: 'a line half in', to: `       version: ${FAKE_LINK}\n` },
    ].map(({ what, to }) => ({
      what,
      pushed: relocked([RUNNER_VERSION, to]),
      line: to.split('\n')[0] ?? '',
    })),
    ...[
      { what: 'a name given twice', more: `        version: ${FAKE_LINK}\n` },
      { what: 'a name given twice, once in quotes', more: `        'version': ${FAKE_LINK}\n` },
      { what: 'a line too far in', more: `          version: ${FAKE_LINK}\n` },
    ].map(({ what, more }) => ({
      what,
      pushed: relocked([RUNNER_VERSION, `${RUNNER_VERSION}${more}`]),
      line: more.trimEnd(),
    })),
    {
      what: 'a value on the next line',
      pushed: relocked([RUNNER_VERSION, `        version:\n          ${FAKE_LINK}\n`]),
      line: FAKE_LINK,
    },
    {
      what: 'a text of lines under another field of a package',
      pushed: relocked(['    hasBin: true\n    peer', '    hasBin: |-\n      true\n    peer']),
      line: '    hasBin: |-',
    },
    {
      what: 'a deprecation whose first line stands too far in',
      pushed: relocked([DEPRECATION, '    deprecated: |-\n        far\n      near\n']),
      line: '        far',
    },
    {
      what: 'the same after a line of nothing but spaces',
      pushed: relocked([DEPRECATION, '    deprecated: |-\n      \n        far\n      near\n']),
      line: '        far',
    },
    {
      what: 'a deprecation’s line not far enough in',
      pushed: relocked([DEPRECATION, `    deprecated: |-\n      near\n    ${FAKE_LINK}\n`]),
      line: FAKE_LINK,
    },
    { what: 'a comment', pushed: `${LOCK}# x\n`, line: '# x' },
    {
      what: 'a comment after a value',
      pushed: relocked(['zod: 4.1.0\n', 'zod: 4.1.0 # x\n']),
      line: '# x',
    },
    { what: 'a tab', pushed: relocked(['zod: 4.1.0\n', 'zod: 4.1.0\t\n']), line: '\t' },
    {
      what: 'Windows line ends from a line on',
      pushed: relocked(['overrides:\n', 'overrides:\r\n']),
      line: '\r',
    },
    {
      what: 'a line’s end of Unicode’s in a text',
      pushed: relocked(['Renamed:', `Renamed\u2028version: ${FAKE_LINK}:`]),
      line: '\u2028',
    },
    { what: 'a byte-order mark', pushed: `\ufeff${LOCK}`, line: '\ufeff' },
    {
      what: 'an item in no list',
      pushed: relocked([HELPER, `${HELPER}        - x\n`]),
      line: '- x',
    },
    { what: 'a document with nothing in it', pushed: `${LOCK}---\n`, line: '---' },
    { what: 'an end of the document', pushed: `${LOCK}...\n`, line: '...' },
    { what: 'no line end at the end', pushed: LOCK.slice(0, -1), line: '  zod@4.1.0: {}' },
    { what: 'an empty file', pushed: '', line: '' },
  ])('waits for the label and names the line: $what', ({ pushed: after, line }) => {
    const result = look({ scene: locked(after), labels: [] });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(LOCK_WAITS(STOPS_AT(after, line)));
    expect(result.status).toBe(0);
  });

  it.each<{ what: string; files: Scene['files']; whys: Record<string, string> }>([
    {
      what: 'one that is as unreadable as before',
      files: { [LOCKFILE]: { base: `${LOCK}# x\n`, pushed: `${LOCK}# x\n` } },
      whys: { [LOCKFILE]: STOPS_AT(`${LOCK}# x\n`, '# x') },
    },
    {
      what: 'one that main left unreadable and the branch did not',
      files: { [LOCKFILE]: { base: `${LOCK}# x\n`, pushed: LOCK } },
      whys: { [LOCKFILE]: `where it comes from main, ${STOPS_AT(`${LOCK}# x\n`, '# x')}` },
    },
    {
      what: 'a file taken out',
      files: { [LOCKFILE]: { base: LOCK } },
      whys: { [LOCKFILE]: 'it is deleted' },
    },
    {
      what: 'a new one',
      files: { 'packages/new/pnpm-lock.yaml': { pushed: LOCK } },
      whys: { 'packages/new/pnpm-lock.yaml': 'it is new' },
    },
    {
      what: 'a new one in capitals',
      files: { 'PNPM-LOCK.YAML': { pushed: LOCK } },
      whys: { 'PNPM-LOCK.YAML': 'it is new' },
    },
    {
      what: 'a file moved',
      files: { [LOCKFILE]: { base: LOCK }, 'packages/new/pnpm-lock.yaml': { pushed: LOCK } },
      whys: { 'packages/new/pnpm-lock.yaml': 'it is new', [LOCKFILE]: 'it is deleted' },
    },
  ])('waits for the label and says what became of the file: $what', ({ files, whys }) => {
    const unchanged = Object.values(files).every(({ base, pushed: at }) => base === at);
    const result = look({
      scene: { after: Object.keys(files), files },
      // One that is the same at both commits is looked at only if the branch's own tree is new.
      more: unchanged ? { [`git/trees/${MAIN}?recursive=1`]: tree({}) } : {},
      labels: [],
    });
    expect(result.calls).toEqual([]);
    const named = Object.entries(whys).map(([path, why]) => `${path} (${why})`);
    expect(result.summary).toBe(
      `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: changes the checks (${named.join(', ')}); waits for the owner's checks-ok label\n`,
    );
    expect(result.status).toBe(0);
  });

  it.each<{ what: string; pushed: string; base?: string; author?: string }>([
    { what: 'a bump, and the peer it is', pushed: relocked(...BUMPED) },
    {
      what: 'a Dependabot group',
      author: 'app/dependabot',
      pushed: relocked(
        ...BUMPED,
        ['tinyrainbow@3.1.0', 'tinyrainbow@3.2.0'],
        [sha512('t'), sha512('u')],
        ['tinyrainbow@3.1.0', 'tinyrainbow@3.2.0'],
        ['tinyrainbow: 3.1.0', 'tinyrainbow: 3.2.0'],
      ),
    },
    {
      what: 'a package added',
      pushed: relocked(
        [
          'packages:\n\n  string',
          `packages:\n\n  '@x/new@1.0.0':\n    resolution: {integrity: ${sha512('n')}}\n\n  string`,
        ],
        ['snapshots:\n\n  string', "snapshots:\n\n  '@x/new@1.0.0': {}\n\n  string"],
        [HELPER, `      '@x/new': 1.0.0\n${HELPER}`],
      ),
    },
    {
      what: 'a package taken out',
      pushed: relocked(
        [HELPER, ''],
        [
          `  tinyrainbow@3.1.0:\n    resolution: {integrity: ${sha512('t')}}\n    cpu: [x64, arm64]\n\n`,
          '',
        ],
        ['  tinyrainbow@3.1.0: {}\n\n', ''],
      ),
    },
    {
      what: 'a package in quotes, and a peer taken out',
      pushed: relocked(
        [RUNNER_VERSION, "        version: '5.1.2'\n"],
        ['vitest@5.1.2(zod@4.1.0)', 'vitest@5.1.2'],
      ),
    },
    {
      what: 'a bump of an alias that is there',
      pushed: relocked(
        ['string-width@4.2.3:', 'string-width@4.3.0:'],
        ['string-width@4.2.3: {}', 'string-width@4.3.0: {}'],
        ['string-width@4.2.3\n', 'string-width@4.3.0\n'],
      ),
    },
    {
      what: 'a new pnpm',
      pushed: relocked(
        [PNPM_VERSION, PNPM_VERSION.replaceAll('12.10.1', '12.11.0')],
        ["linux-x64@12.10.1'", "linux-x64@12.11.0'"],
        ['  pnpm@12.10.1:', '  pnpm@12.11.0:'],
        ["linux-x64@12.10.1'", "linux-x64@12.11.0'"],
        ['  pnpm@12.10.1:', '  pnpm@12.11.0:'],
        ["linux-x64': 12.10.1", "linux-x64': 12.11.0"],
      ),
    },
    {
      what: 'the plain fields of a package',
      pushed: relocked(
        ["{node: '>=8'}", "{node: '>=10', npm: '>=9'}"],
        ["'Renamed: see https://example.com # now'", '"It\\u2019s \\"old\\""'],
        ['cpu: [x64, arm64]', 'os: [linux]\n    libc: [musl]\n    bundledDependencies:\n      - x'],
      ),
    },
    {
      what: 'the same entries in another order',
      pushed: relocked(
        ['  autoInstallPeers: true\n', ''],
        [
          '  excludeLinksFromLockfile: false\n',
          '  excludeLinksFromLockfile: false\n  autoInstallPeers: true\n',
        ],
      ),
    },
    ...[
      {
        what: 'a text of two lines',
        to: '|-\n      Use zod.\n      version: link:../../tools/fake',
      },
      {
        what: 'one with a gap and marks of its own',
        to: '|-\n      # Use: zod\n\n        - it\n      ---',
      },
      { what: 'one whose text ends in a line end', to: '|\n      Use zod.\n      Now.' },
      { what: 'one that ends in two', to: '|+\n      Use zod.\n' },
      { what: 'one whose first line stands further in', to: '|2-\n        Use zod.\n      Now.' },
      ...['⚠️ Use zod', '_old_', '$x', '+x', ';x', '~x', 'é', 'Устарел, zod', '\\x', '(x)'].map(
        (to) => ({ what: to, to }),
      ),
    ].map(({ what, to }) => ({
      what: `a deprecation as pnpm writes it: ${what}`,
      pushed: relocked([DEPRECATION, `    deprecated: ${to}\n`]),
    })),
    {
      what: 'engines with names of every kind',
      pushed: relocked([
        "{node: '>=8'}",
        "{'@x/y': '1', a_b: '1', node js: '1', npm-cli: '>=1', node2: ^1 || ^2, node: '>=1, <3'}",
      ]),
    },
    {
      what: 'a package held where the runner names no peer',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, PEER_HELD),
    },
    {
      what: 'a peer the runner’s snapshot does not hold',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, AS_PEER),
    },
    {
      what: 'a peer marked optional',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, AS_PEER, PEER_HELD, [
        PEER_META,
        `      fake:\n        optional: true\n${PEER_META}`,
      ]),
    },
    {
      what: 'a peer that is a direct dependency of the same package',
      base: WITH_FAKE,
      pushed: relocked(...ADDED, AS_PEER, PEER_HELD, OWN_FAKE('1.0.0')),
    },
    {
      what: 'the same peer, each with the peers of its own in brackets',
      base: WITH_FAKE,
      pushed: relocked(
        ...ADDED,
        ['  fake@1.0.0: {}\n', '  fake@1.0.0(zod@4.1.0): {}\n\n  fake@1.0.0: {}\n'],
        AS_PEER,
        PEER_HELD,
        OWN_FAKE('1.0.0(zod@4.1.0)'),
      ),
    },
    {
      what: 'a peer of a package that no package of ours depends on itself',
      base: WITH_FAKE,
      pushed: relocked(
        ...ADDED,
        [
          '    cpu: [x64, arm64]\n',
          "    cpu: [x64, arm64]\n    peerDependencies:\n      fake: '*'\n",
        ],
        [
          '  tinyrainbow@3.1.0: {}\n',
          '  tinyrainbow@3.1.0:\n    dependencies:\n      fake: 1.0.0\n',
        ],
      ),
    },
    {
      what: 'a bump of a package with commands',
      pushed: relocked(
        [RUNNER_VERSION, '        version: 5.2.0(zod@4.1.0)\n'],
        ['  vitest@5.1.2:', '  vitest@5.2.0:'],
        ['vitest@5.1.2(zod@4.1.0)', 'vitest@5.2.0(zod@4.1.0)'],
      ),
    },
    {
      what: 'a peer with no commands, brought along',
      pushed: relocked(...ADDED, AS_PEER, PEER_HELD).replace(
        `${sha512('n')}}\n    hasBin: true\n`,
        `${sha512('n')}}\n`,
      ),
    },
    {
      what: 'a bump of a peer that is brought along already',
      base: relocked(...ADDED, AS_PEER, PEER_HELD),
      pushed: relocked(...ADDED, AS_PEER, PEER_HELD).replaceAll(
        /(fake(?:@|: ))1\.0\.0/g,
        '$12.0.0',
      ),
    },
  ])('merges without the label: $what', ({ pushed: after, base, author = 'techaust' }) => {
    const result = look({
      scene: locked(after, base),
      labels: [],
      author,
      title: 'build(deps): Bump the production group with 2 updates',
    });
    expect(result.summary).toContain(`at ${SHAS.pushed}: merge\n`);
    expect(result.calls).toEqual(MERGED);
  });

  it('is left to the next look when its entries cannot be compared', () => {
    const result = look({
      scene: { ...locked(relocked(['uuid: ^11.1.1', 'uuid: ^12.0.0'])), judgingFails: true },
      labels: [],
    });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(
      `Pull request 7: skip: the entries of ${LOCKFILE} could not be compared; the next look tries again.\n`,
    );
    expect(result.status).toBe(1);
  });

  describe('after the label', () => {
    /** An override the pull request brought, which the owner approved. */
    const OWN_OVERRIDE = 'uuid: ^11.1.1\n  cross-spawn: ^7.1.2\n';
    const APPROVED = relocked(['uuid: ^11.1.1\n', OWN_OVERRIDE]);
    const since = (after: string, theirs?: string): Look => ({
      scene: {
        before: [LOCKFILE],
        after: [LOCKFILE],
        later: theirs !== undefined,
        files: {
          [LOCKFILE]: {
            base: LOCK,
            ours: APPROVED,
            ...(theirs === undefined ? {} : { theirs }),
            pushed: after,
          },
        },
      },
    });
    const approvedAnd = (...changes: [string, string][]) =>
      relocked(['uuid: ^11.1.1\n', OWN_OVERRIDE], ...changes);
    const mainMoved = LOCK.replace('overrides:\n', 'overrides:\n  zod: ^4.1.0\n');

    it.each<{ what: string; options: Look }>([
      {
        what: 'nothing pushed since',
        options: { ...since(APPROVED), pushes: [made('09:00:00', SHAS.pushed)] },
      },
      { what: 'an ordinary bump pushed', options: since(approvedAnd(...BUMPED)) },
      {
        what: 'main’s own override taken in',
        options: since(APPROVED.replace('overrides:\n', 'overrides:\n  zod: ^4.1.0\n'), mainMoved),
      },
    ])('stays, and the pull request merges: $what', ({ options }) => {
      const result = look(options);
      expect(result.calls).toEqual(MERGED);
      expect(result.status).toBe(0);
    });

    it.each<{ what: string; options: Look; names: string }>([
      {
        what: 'a link pushed',
        options: since(approvedAnd([RUNNER_VERSION, `        version: ${FAKE_LINK}\n`])),
        names: 'apps/web > vitest (new)',
      },
      {
        what: 'a package with commands inside another’s entry',
        options: since(approvedAnd(...ADDED, PEER_HELD)),
        names: 'fake has commands (new)',
      },
      {
        what: 'a peer brought along by the lockfile',
        options: since(approvedAnd(...ADDED, AS_PEER, PEER_HELD)),
        names: 'fake has commands (new), vitest brings fake (new)',
      },
      {
        what: 'an approved one pointed elsewhere',
        options: since(approvedAnd(['cross-spawn: ^7.1.2', 'cross-spawn: link:tools/fake'])),
        names: 'overrides > cross-spawn (changed)',
      },
      {
        what: 'another in the approved one’s place',
        options: since(relocked(['uuid: ^11.1.1\n', 'uuid: ^11.1.1\n  zod: ^4.1.0\n'])),
        names: 'overrides > cross-spawn (gone), overrides > zod (new)',
      },
      {
        what: 'main’s override dropped',
        options: since(APPROVED, mainMoved),
        names: 'overrides > zod (gone)',
      },
    ])('is taken off, and the summary names the entry: $what', ({ options, names }) => {
      refuses(
        options,
        `the push changed ${names} of ${LOCKFILE} beyond taking main into the branch`,
      );
    });

    // A form pnpm writes and these definitions do not know yet.
    const UNKNOWN = `${APPROVED}# x\n`;
    const STOPPED = STOPS_AT(UNKNOWN, '# x');
    const AT = (commit: string) =>
      `the entries of ${LOCKFILE} could not be read at ${commit}: ${STOPPED}`;
    const taking = (sides: {
      base?: string;
      ours: string;
      theirs: string;
      pushed: string;
    }): Look => ({
      scene: {
        before: [LOCKFILE],
        after: [LOCKFILE],
        later: true,
        files: { [LOCKFILE]: { base: LOCK, ...sides } },
      },
    });

    it.each<{ what: string; options: Look }>([
      { what: 'pushed', options: since(UNKNOWN) },
      {
        what: 'brought by the pull request, main’s left as it was',
        options: taking({ ours: UNKNOWN, theirs: LOCK, pushed: UNKNOWN }),
      },
      {
        what: 'merged from both sides',
        options: taking({
          ours: UNKNOWN,
          theirs: mainMoved,
          pushed: UNKNOWN.replace('overrides:\n', 'overrides:\n  zod: ^4.1.0\n'),
        }),
      },
    ])('is taken off when the lockfile cannot be read: $what', ({ options }) => {
      const approved = options.scene.files[LOCKFILE]?.ours === UNKNOWN;
      refuses(options, AT(approved ? SHAS.ours : SHAS.pushed));
    });

    it('stays when the lockfile cannot be read and taking main in left it as main has it', () => {
      // Another checks file still needs the label; main has brought the same lockfile meanwhile.
      const kept = (after: string, base = LOCK, ours = UNKNOWN): Look => ({
        scene: {
          before: [LOCKFILE, BUDGET],
          after: after === UNKNOWN ? [BUDGET] : [LOCKFILE, BUDGET],
          later: true,
          files: {
            [LOCKFILE]: { base, ours, theirs: UNKNOWN, pushed: after },
            [BUDGET]: {
              base: budget(ROUTES),
              ours: budget(OWN),
              theirs: budget(ROUTES),
              pushed: budget(OWN),
            },
          },
        },
      });
      const result = look(kept(UNKNOWN));
      expect(result.calls).toEqual(MERGED);
      // The push was judged, the lockfile with it.
      expect(result.reads).toContain(`contents/${LOCKFILE}?ref=${SHAS.ours}`);
      const linked = UNKNOWN.replace(RUNNER_VERSION, `        version: ${FAKE_LINK}\n`);
      refuses(kept(linked), AT(SHAS.ours));
      // What the owner approved in it is gone: main's file, but not by taking main in.
      const more = UNKNOWN.replace('overrides:\n', 'overrides:\n  zod: ^4.1.0\n');
      refuses(
        kept(UNKNOWN, UNKNOWN, more),
        `the entries of ${LOCKFILE} could not be read at ${SHAS.ours}: ${STOPS_AT(more, '# x')}`,
      );
    }, 60_000);
  });
});

describe.skipIf(noJq)('a lockfile over the size GitHub gives whole', () => {
  // The contents API answers with the blob's name and no text; the blob is then read by itself.
  const large = (text: string) => ({
    type: 'file',
    sha: blobSha(text),
    encoding: 'none',
    content: '',
  });
  const blob = (text: string, answer: Reply = { ...contents(text), type: undefined }): Replies => ({
    [`git/blobs/${blobSha(text)}`]: answer,
  });
  const BUMP = relocked(...BUMPED);
  const LINKED = relocked([RUNNER_VERSION, '        version: link:../../tools/fake\n']);
  const scene = (after: string): Scene => locked(large(after), large(LOCK));
  const NAMED = `${ENTRIES}: apps/web > vitest (new)`;

  it('is read from its blob', () => {
    const bumped = look({ scene: scene(BUMP), labels: [], more: { ...blob(LOCK), ...blob(BUMP) } });
    expect(bumped.calls).toEqual(MERGED);
    expect(bumped.reads).toContain(`git/blobs/${blobSha(BUMP)}`);
    const linked = look({
      scene: scene(LINKED),
      labels: [],
      more: { ...blob(LOCK), ...blob(LINKED) },
    });
    expect(linked.calls).toEqual([]);
    expect(linked.summary).toBe(LOCK_WAITS(NAMED));
  }, 60_000);

  it('is read from its blob after the label too', () => {
    const bumped = look({ scene: scene(BUMP), more: { ...blob(LOCK), ...blob(BUMP) } });
    expect(bumped.calls).toEqual(MERGED);
    refuses(
      {
        scene: scene(LINKED),
        more: { ...blob(LOCK), ...blob(LINKED) },
      },
      `the push changed apps/web > vitest (new) of ${LOCKFILE} beyond taking main into the branch`,
    );
  }, 60_000);

  it.each<{ what: string; pushed: Reply; more: Replies }>([
    {
      what: 'a blob that is another’s',
      pushed: large(LINKED),
      more: { ...blob(LOCK), ...blob(LINKED, contents(BUMP)) },
    },
    {
      what: 'a blob with no text',
      pushed: large(LINKED),
      more: { ...blob(LOCK), ...blob(LINKED, large(LINKED)) },
    },
    {
      what: 'a text cut short',
      pushed: { ...contents(LINKED), content: contents(LOCK).content },
      more: {},
    },
    { what: 'no name of a blob', pushed: { ...large(LINKED), sha: null }, more: {} },
  ])('counts as unread: $what', ({ pushed: after, more }) => {
    const waits = look({ scene: locked(after), labels: [], more });
    expect(waits.calls).toEqual([]);
    expect(waits.summary).toBe(LOCK_WAITS(NOT_WHOLE));
    refuses(
      { scene: locked(after), more },
      `${LOCKFILE} could not be read whole at ${SHAS.pushed}`,
    );
  });

  it.each<{ what: string; pushed: Reply; more: Replies }>([
    { what: 'the file', pushed: 'fail', more: {} },
    { what: 'the blob', pushed: large(LINKED), more: blob(LINKED, 'fail') },
  ])(
    'is left to the next look, the label on, when the read of $what fails',
    ({ pushed: after, more }) => {
      for (const labels of [[], ['checks-ok']]) {
        const result = look({ scene: locked(after), labels, more });
        expect(result.calls).toEqual([]);
        expect(result.summary).toBe(
          `Pull request 7: skip: the keys of ${LOCKFILE} could not be read; the next look tries again.\n`,
        );
        expect(result.status).toBe(1);
      }
      // Where only the judging of the push reads it, as at the commit the owner approved.
      cannotRead(
        {
          before: [LOCKFILE],
          after: [LOCKFILE],
          files: { [LOCKFILE]: { base: LOCK, ours: after, pushed: LOCK } },
        },
        `${LOCKFILE} could not be read at ${SHAS.ours}`,
        more,
      );
    },
  );
});

/** A lockfile's names line by line, without the definitions: `[path, value]`. */
function* linesOf(text: string): Generator<[path: string[], value: string]> {
  let path: string[] = [];
  for (const line of text.split('\n')) {
    const [, indent = '', key = '', value = ''] =
      /^((?: {2})*)('[^']+'|[^\s'-].*?):(?: (.*))?$/.exec(line) ?? [];
    if (key === '') continue;
    path = [...path.slice(0, indent.length / 2), key.replaceAll("'", '')];
    yield [path, value.replaceAll("'", '')];
  }
}

/** The peers that a dependency of a package of ours brings into its folder of commands. */
function peersBroughtIn(lockfile: string): string[] {
  const own = new Map<string, Map<string, string>>();
  const peers = new Set<string>();
  const optional = new Set<string>();
  const held = new Map<string, string>();
  const commands = new Set<string>();
  for (const [[top, of = '', kind = '', name = '', field], value] of linesOf(
    lockfile.slice(lockfile.lastIndexOf('\n---\n')),
  )) {
    const what = `${of} ${name}`;
    if (top === 'importers' && field === 'version') {
      own.set(of, (own.get(of) ?? new Map<string, string>()).set(name, value));
    }
    if (top === 'packages' && kind === 'hasBin') commands.add(of);
    if (top === 'packages' && kind === 'peerDependencies' && name !== '') peers.add(what);
    if (top === 'packages' && field === 'optional' && value === 'true') optional.add(what);
    if (top === 'snapshots' && /^(d|optionalD)ependencies$/.test(kind) && name !== '')
      held.set(what, value);
  }
  return [...own.values()].flatMap((direct) =>
    [...direct].flatMap(([name, version]) => {
      const at = `${name}@${version}`;
      const entry = at.replace(/\(.*/, '');
      return [...peers]
        .filter((pair) => pair.startsWith(`${entry} `) && !optional.has(pair))
        .map((pair) => pair.slice(entry.length + 1))
        .filter((peer) => {
          const there = held.get(`${at} ${peer}`)?.replace(/\(.*/, '');
          return (
            there !== undefined &&
            there !== direct.get(peer)?.replace(/\(.*/, '') &&
            commands.has(`${peer}@${there}`)
          );
        })
        .map((peer) => `${name} brings ${peer}`);
    }),
  );
}

describe.skipIf(noJq)('the repository’s own lockfile', () => {
  const text = readFileSync(`${root}${LOCKFILE}`, 'utf8');
  const workspace = readFileSync(`${root}pnpm-workspace.yaml`, 'utf8');

  it('is read whole, and holds only what the workspace and the package.json files ask for', () => {
    const result = spawnSync('jq', ['-Rsc', `${LOCK_KEYS} lock_keys`], {
      input: text,
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    const entries = JSON.parse(result.stdout) as Record<string, (true | [string[], string])[]>;
    const found = Object.fromEntries(
      Object.entries(entries).map(([name, values]) => [
        name,
        values.map((value) => (value === true ? true : value[1].replace(/^'(.*)'$/, '$1'))),
      ]),
    );

    const folders = ['apps', 'packages', 'tools'].flatMap((parent) =>
      readdirSync(`${root}${parent}`).map((name) => `${parent}/${name}`),
    );
    const manifests = folders
      .filter((folder) => existsSync(`${root}${folder}/package.json`))
      .map((folder) => {
        const own = JSON.parse(readFileSync(`${root}${folder}/package.json`, 'utf8')) as {
          name: string;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        };
        return { folder, name: own.name, asks: { ...own.dependencies, ...own.devDependencies } };
      });
    const links = manifests.flatMap(({ folder, asks }) =>
      Object.entries(asks)
        .filter(([, version]) => version.startsWith('workspace:'))
        .map(([name]) => {
          const target = manifests.find((other) => other.name === name)?.folder ?? 'none';
          const path = relative(folder, target).replaceAll('\\', '/');
          return [`${folder} > ${name}`, [`link:${path}`]] as const;
        }),
    );
    const [, asked = ''] = /^overrides:\n((?: .*\n|\n)*)/m.exec(workspace) ?? [];
    const overrides = [...asked.matchAll(/^ {2}(?:'([^']+)'|([^\s#'][^:]*)): (\S+)$/gm)].map(
      ([, quoted, plain = '', version = '']) => {
        const name = quoted ?? plain;
        return [
          `overrides > ${name.includes(' ') ? JSON.stringify(name) : name}`,
          [version],
        ] as const;
      },
    );
    // Found by their look in the snapshots, without the definitions.
    const aliases = [
      ...text.matchAll(/^ {6}'?([^\s']+)'?: '?((?:@[^\s/]+\/)?[^\s@/(\d][^\s@/(]*)@\d[^\n]*$/gm),
    ].map(([, name = '', target = '']) => [`${name} is ${target}`, [true]] as const);
    const peers = peersBroughtIn(text).map((pair) => [pair, [true]] as const);
    // Every entry's name is the last line of its depth before its `hasBin`.
    const main = text.lastIndexOf('\n---\n');
    const commands = [
      ...text.matchAll(/^ {2}'?(\S[^\s']*)@\d[^\n]*\n(?: {4}[^\n]*\n)*? {4}hasBin: true$/gm),
    ].map(
      ({ index, 1: name = '' }) =>
        [`${index < main ? 'document 1 > ' : ''}${name} has commands`, [true]] as const,
    );
    expect(peers.length).toBeGreaterThan(0);
    expect(commands.length).toBeGreaterThan(50);
    expect(links.length).toBeGreaterThan(10);
    expect(overrides.length).toBeGreaterThan(0);
    expect(aliases.length).toBeGreaterThan(0);

    // A setting the workspace does not name stands as pnpm has it.
    const setting = (name: string, usual: string) =>
      new RegExp(`^${name}: (\\S+)$`, 'm').exec(workspace)?.[1] ?? usual;
    expect(found).toEqual({
      'document 1 > lockfileVersion': ['9.0'],
      lockfileVersion: ['9.0'],
      'settings > autoInstallPeers': [setting('autoInstallPeers', 'true')],
      'settings > excludeLinksFromLockfile': [setting('excludeLinksFromLockfile', 'false')],
      ...Object.fromEntries([...links, ...overrides, ...aliases, ...commands, ...peers]),
    });
  }, 60_000);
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

  const HERE = { headRefOid: SHAS.pushed };
  const AWAY = { headRefOid: 'other-sha' };

  it.each<{ name: string; scene: Scene }>([
    { name: 'a plain one', scene: PLAIN },
    { name: 'one whose approval stands', scene: KEPT },
    { name: 'one whose approval lapsed', scene: CHANGED },
  ])(
    'is left to the next look when the branch moved meanwhile, the label with it: $name',
    ({ scene }) => {
      const moved = look({ scene, turns: [HERE, HERE, AWAY] });
      expect(moved.calls).toEqual([]);
      expect(moved.summary).toBe(
        `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: the branch moved to other-sha during this look\n`,
      );
      expect(moved.status).toBe(0);
    },
  );

  it.each([
    { last: AWAY, why: 'a newer commit than the one tested' },
    { last: HERE, why: 'the pull request changed during this look' },
  ])('is left to the next look when the branch moved before it was judged: $why', (moved) => {
    const sooner = look({ scene: PLAIN, turns: [HERE, AWAY, moved.last] });
    expect(sooner.calls).toEqual([]);
    expect(sooner.summary).toContain(`skip: ${moved.why}`);
  });

  const LABEL = { name: 'checks-ok' };
  const HOLD = { name: 'hold' };

  it.each<{ name: string; scene: Scene; change: { labels: object[]; baseRefName?: string } }>([
    { name: 'hold added to a plain one', scene: PLAIN, change: { labels: [LABEL, HOLD] } },
    { name: 'hold added to an approved one', scene: KEPT, change: { labels: [LABEL, HOLD] } },
    { name: 'the label off an approved one', scene: KEPT, change: { labels: [] } },
    { name: 'the label off a lapsed one', scene: CHANGED, change: { labels: [] } },
    { name: 'another base', scene: KEPT, change: { baseRefName: 'other', labels: [LABEL] } },
  ])('is left to the next look when it changed meanwhile: $name', ({ scene, change }) => {
    const result = look({ scene, turns: [{}, {}, change] });
    expect(result.calls).toEqual([]);
    expect(result.summary).toBe(
      `Pull request 7 on ${BRANCH} at ${SHAS.pushed}: skip: the pull request changed during this look\n`,
    );
    expect(result.status).toBe(0);
  });

  it('waits for the owner when a list is cut short', () => {
    const cut = look({ scene: PLAIN, labels: [], cut: true });
    expect(cut.calls).toEqual([]);
    expect(cut.summary).toContain('skip: more files than GitHub lists');
  });

  // Never the same as another commit's.
  it.each<{ name: string; text: Reply }>([
    {
      name: 'over the size GitHub gives whole',
      text: { type: 'file', encoding: 'none', content: '' },
    },
    { name: 'not JSON', text: 'not json' },
    { name: 'two JSON objects', text: '{} {}' },
  ])('waits for the owner when a package.json cannot be read: $name', ({ text }) => {
    const unread = look({
      scene: { after: [PACKAGE], files: { [PACKAGE]: { base: text, pushed: text } } },
      more: { [`git/trees/${MAIN}?recursive=1`]: tree({}) },
      labels: [],
    });
    expect(unread.calls).toEqual([]);
    expect(unread.summary).toContain(
      `skip: changes the checks (${PACKAGE} (a key the checks depend on))`,
    );
  });

  it('is left to the next look when the read of a package.json fails', () => {
    const failed = look({
      scene: { after: [PACKAGE], files: { [PACKAGE]: { base: manifest({}), pushed: 'fail' } } },
      labels: [],
    });
    expect(failed.calls).toEqual([]);
    expect(failed.summary).toContain(`the keys of ${PACKAGE} could not be read`);
    expect(failed.status).toBe(1);
  });

  // Each of these, put into an address as it is, reads a package.json that did not change.
  it.each([
    'packages/%64b/package.json',
    'package.json#x/package.json',
    'package.json?x/package.json',
    'package.json\npackages/db/package.json',
  ])('is the file itself, however its folder is named: %j', (path) => {
    const plain = manifest({ test: 'vitest run' });
    const more: Replies = { 'contents/package.json': contents(plain) };
    for (const other of ['package.json', 'packages/db/package.json']) {
      for (const sha of [MAIN, SHAS.pushed]) {
        more[`contents/${other}?ref=${sha}`] = contents(plain);
      }
    }
    const scene: Scene = {
      after: [path],
      files: { [path]: { pushed: manifest({ postinstall: 'node steal.js' }) } },
    };
    const result = look({ scene, labels: [], more });
    expect({ path, calls: result.calls }).toEqual({ path, calls: [] });
    expect(result.summary).toContain(
      `skip: changes the checks (${address(path)} (a key the checks depend on))`,
    );
  });

  describe.each([
    // GitHub answers a link with the text of the file it points to, which is the same here.
    { path: PACKAGE, mode: '120000' },
    { path: 'apps/web/vitest.config.ts', mode: '120000' },
    { path: 'packages/domain/src/ai/new', mode: '120000' },
    { path: 'packages/new', mode: '160000' },
  ])('with a link or a submodule ($mode) at $path', ({ path, mode }) => {
    it.each([{ labels: [] }, { labels: ['checks-ok'] }])(
      'waits for a person, labelled $labels',
      ({ labels }) => {
        const text = manifest({ test: 'vitest run' });
        const result = look({
          scene: { before: [path], after: [path], files: { [path]: { base: text, ours: text } } },
          more: {
            [`contents/${path}?ref=${SHAS.pushed}`]: contents(text),
            [`git/trees/${SHAS.pushed}?recursive=1`]: tree({ [path]: 'link' }, false, {
              [path]: mode,
            }),
          },
          labels,
        });
        expect(result.calls).toEqual([]);
        expect(result.summary).toContain(
          `skip: a link or a submodule in place of a file (${path}); waits for a person`,
        );
      },
    );
  });

  it('takes an executable file for a file', () => {
    const script = look({
      scene: PLAIN,
      labels: [],
      more: {
        [`git/trees/${SHAS.pushed}?recursive=1`]: tree({ [SCREEN]: 'changed' }, false, {
          [SCREEN]: '100755',
        }),
      },
    });
    expect(script.calls).toEqual(MERGED);
  });

  it('waits for a person when a file or the branch has a name that cannot be read back', () => {
    const why = 'skip: a file or branch name that cannot be read back; waits for a person';
    for (const labels of [[], ['checks-ok']]) {
      const file = look({ scene: { after: ['.github/workflows/a\ufffd.yml'], files: {} }, labels });
      expect(file.calls).toEqual([]);
      expect(file.summary).toContain(why);
    }
    const branch = look({ scene: PLAIN, branch: 'fix/\ufffd', labels: [] });
    expect(branch.calls).toEqual([]);
    expect(branch.summary).toContain(why);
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

  it('finds a checks file among thousands', () => {
    const many = Array.from(
      { length: 3000 },
      (_, i) => `apps/web/src/a-folder-with-a-name/f${i}.ts`,
    );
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

  it.each<{ name: string; last: { state: string; headRefOid?: string } }>([
    { name: 'still open', last: open },
    { name: 'closed', last: { state: 'CLOSED' } },
    { name: 'merged at another commit', last: { state: 'MERGED', headRefOid: 'other-sha' } },
  ])(
    'fails the run when it did not, and touches neither the branch nor main: $name',
    ({ last }) => {
      const result = look({ scene: PLAIN, refuses: MERGE, turns: [open, open, open, last] });
      expect(result.calls).toEqual(MERGED.slice(0, 1));
      expect(result.summary).toContain('GitHub did not merge it');
      expect(result.status).toBe(1);
    },
  );

  it('still starts CI on main when the branch cannot be deleted', () => {
    const result = look({ scene: PLAIN, refuses: 'gh api -X DELETE' });
    expect(result.calls).toEqual(MERGED);
    expect(result.status).toBe(1);
  });
});

describe.skipIf(noJq)('a merged pull request', () => {
  it.each(['other#x', 'fix/%6dain', 'main#x'])(
    'has its own branch deleted, however it is named: %j',
    (branch) => {
      const result = look({ scene: PLAIN, labels: [], branch });
      expect(result.calls).toEqual([
        MERGED[0],
        `gh api -X DELETE repos/o/r/git/refs/heads/${address(branch)}`,
        MERGED[2],
      ]);
    },
  );

  it('leaves main to be tested by hand when CI could not be started on it', () => {
    const result = look({ scene: PLAIN, refuses: 'gh workflow run' });
    expect(result.calls).toEqual(MERGED);
    expect(result.summary).toContain(
      'Could not start CI on main; start it by hand (slice-integration, section 8).',
    );
    expect(result.summary).not.toContain('the next look');
    expect(result.status).toBe(1);
  });
});

describe.skipIf(noJq)('a pull request whose CI run failed', () => {
  const UPDATE = `gh api -X PUT repos/o/r/pulls/7/update-branch -f expected_head_sha=${SHAS.pushed}`;
  const failed = { scene: PLAIN, ci: 'failure' } as const;

  it('takes main in and is tested again once main has moved since the run that failed', () => {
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

  it.each<{ name: string; options: Partial<Look> }>([
    { name: 'labelled hold', options: { labels: ['hold'] } },
    { name: 'waiting for the label', options: { scene: KEPT, labels: [] } },
  ])('is left alone when it could not merge anyway: $name', ({ options }) => {
    expect(look({ ...failed, behind: 1, ...options }).calls).toEqual([]);
  });

  it('loses a label that lapsed, and takes no main in', () => {
    refuses(
      { ...failed, scene: CHANGED, behind: 1 },
      `the push changed ${BUDGET} beyond taking main into the branch`,
    );
  });

  it('is not tried again when its run was tested with the main there is', () => {
    // A pull_request run tests the merge with main as it was then, though the branch is behind it.
    const result = look({ ...failed, behind: 3, mainPushed: '10:59:00' });
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain(
      'skip: its latest CI run did not pass, with main as it is now',
    );
    expect(result.status).toBe(0);
    const unread = look({
      ...failed,
      behind: 3,
      more: { 'activity?ref=refs/heads/main&per_page=1': 'fail' },
    });
    expect(unread.calls).toEqual([]);
    expect(unread.status).toBe(1);
    // A passed run never asks, and takes main in whenever it is behind.
    const green = look({
      scene: PLAIN,
      behind: 1,
      mainPushed: '10:59:00',
      refuses: 'gh api -X PUT',
    });
    expect(green.calls).toEqual([UPDATE]);
  });

  it('starts no live evals run when it takes main in; a passed one does', () => {
    const prompt = {
      scene: PROMPTED,
      pushes: [made('09:00:00', SHAS.pushed)],
      behind: 1,
      turns: [{}, {}, {}, { headRefOid: 'taken-sha' }],
    };
    const ci = `gh workflow run ci.yml --ref ${BRANCH}`;
    expect(look({ ...prompt, ci: 'failure' }).calls).toEqual([UPDATE, ci]);
    expect(look(prompt).calls).toEqual([
      UPDATE,
      ci,
      `gh workflow run agent-evals.yml --ref ${BRANCH}`,
    ]);
  });

  it('is left to Dependabot when it is Dependabot’s', () => {
    const bump = {
      author: 'app/dependabot',
      title: 'chore: bump the production group with 3 updates',
      behind: 1,
      labels: [],
    };
    const result = look({ ...failed, ...bump });
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain('a failed Dependabot pull request is left to Dependabot');
    const green = look({ scene: PLAIN, ...bump, refuses: 'gh api -X PUT' });
    expect(green.calls).toEqual([UPDATE]);
  });

  it('is left to a person when main conflicts with it, without failing each look', () => {
    const result = look({ ...failed, behind: 1, refuses: 'gh api -X PUT' });
    expect(result.calls).toEqual([UPDATE]);
    expect(result.summary).toContain('take main into it by hand');
    expect(result.status).toBe(0);
  });
});

// The look that runs every day: no number, and every open pull request in turn.

interface Run {
  event: string;
  status: string;
  conclusion: string | null;
  created_at: string;
}
const ran = (conclusion: string | null, event = 'pull_request'): Run => ({
  event,
  status: conclusion === null ? 'in_progress' : 'completed',
  conclusion,
  created_at: at('11:00:00'),
});
const HELD = ran('action_required');

/** An open pull request, numbered `n`, on the main the look starts with. */
interface Open {
  n: number;
  runs?: Run[];
  files?: string[];
  /** Its head once the look has taken main into it. */
  taken?: string;
}

const openPullRequest = (n: number) => ({
  number: n,
  state: 'OPEN',
  isDraft: false,
  baseRefName: 'main',
  isCrossRepository: false,
  labels: [],
  headRefOid: `sha-${n}`,
  headRefName: `fix/${n}`,
  author: { login: 'techaust' },
  title: `fix: ${n}`,
});

/** Runs a look at every open pull request, the merge of one making the next `main`. */
function lookAtAll(open: Open[], more: Replies = {}, refuses = ''): Ran {
  const replies: Replies = {
    'pr list': open.map(({ n }) => ({ number: n, isCrossRepository: false, isDraft: false })),
    'git/ref/heads/main': {
      turns: ['main-1', 'main-2', 'main-3'].map((sha) => ({ object: { sha } })),
    },
    'git/trees/base?recursive=1': tree({}),
    'activity?ref=refs/heads/main&per_page=1': [pushed('12:00:00', 'x', 'main-1', 'pr_merge')],
  };
  for (const { n, runs = [ran('success')], files = [SCREEN], taken } of open) {
    const pr = openPullRequest(n);
    replies[`pr view ${n}`] =
      taken === undefined ? pr : { turns: [pr, pr, pr, { ...pr, headRefOid: taken }] };
    replies[`actions/workflows/ci.yml/runs?head_sha=sha-${n}&per_page=20`] = {
      workflow_runs: runs,
    };
    for (const [behind, main] of ['main-1', 'main-2', 'main-3'].entries()) {
      replies[`compare/${main}...sha-${n}`] = {
        behind_by: behind,
        merge_base_commit: { sha: 'base' },
      };
    }
    replies[`git/trees/sha-${n}?recursive=1`] = tree(
      Object.fromEntries(files.map((path) => [path, 'changed'])),
    );
  }
  return run(STEP, { ...replies, ...more }, { ONE_PULL_REQUEST: '', FAKE_REFUSES: refuses });
}
const mergedNumber = (n: number) => [
  `gh pr merge ${n} --merge --match-head-commit sha-${n}`,
  `gh api -X DELETE repos/o/r/git/refs/heads/fix/${n}`,
  'gh workflow run ci.yml --ref main',
];

describe.skipIf(noJq)('a look at every open pull request', () => {
  it('merges the first of two green ones and tests the second on the main that made', () => {
    const result = lookAtAll([{ n: 9 }, { n: 8, taken: 'taken-8' }]);
    expect(result.calls).toEqual([
      ...mergedNumber(9),
      'gh api -X PUT repos/o/r/pulls/8/update-branch -f expected_head_sha=sha-8',
      'gh workflow run ci.yml --ref fix/8',
    ]);
    expect(result.status).toBe(0);
  });

  const EVALS_PATH = 'packages/voice/src/claude-stream.ts';

  it.each<{ read: string; one: Partial<Open>; more: Replies }>([
    { read: 'its details', one: {}, more: { 'pr view 9': 'fail' } },
    {
      read: 'its CI runs',
      one: {},
      more: { 'actions/workflows/ci.yml/runs?head_sha=sha-9&per_page=20': 'fail' },
    },
    { read: 'the comparison', one: {}, more: { 'compare/main-1...sha-9': 'fail' } },
    {
      read: 'the comparison, with no commit in common with main',
      one: {},
      more: { 'compare/main-1...sha-9': null },
    },
    { read: 'its files', one: {}, more: { 'git/trees/sha-9?recursive=1': 'fail' } },
    {
      read: 'its scripts',
      one: { files: [PACKAGE] },
      more: { [`contents/${PACKAGE}?ref=sha-9`]: 'fail' },
    },
    {
      read: 'its live evals',
      one: { files: [EVALS_PATH] },
      more: { 'actions/workflows/agent-evals.yml/runs?head_sha=sha-9&per_page=20': 'fail' },
    },
  ])('goes on to the next when one cannot be read: $read', ({ one, more }) => {
    const result = lookAtAll([{ n: 9, ...one }, { n: 8 }], more);
    expect({ more, calls: result.calls }).toEqual({ more, calls: mergedNumber(8) });
    expect(result.summary).toMatch(/^Pull request 9: skip: .+; the next look tries again\.\n/);
    expect(result.status).toBe(1);
  });

  it.each([
    { read: 'second', reads: 1 },
    { read: 'last', reads: 2 },
  ])('goes on to the next when the $read read of its details fails', ({ reads }) => {
    const pr = openPullRequest(9);
    const result = lookAtAll([{ n: 9 }, { n: 8 }], {
      'pr view 9': { turns: [...Array.from({ length: reads }, () => pr), 'fail'] },
    });
    expect(result.calls).toEqual(mergedNumber(8));
    expect(result.status).toBe(1);
  });

  it('stops when main cannot be read again after a merge', () => {
    const result = lookAtAll([{ n: 9 }, { n: 8 }], {
      'git/ref/heads/main': { turns: [{ object: { sha: 'main-1' } }, 'fail'] },
    });
    expect(result.calls).toEqual(mergedNumber(9));
    expect(result.summary).toContain('main could not be read after the merge');
    expect(result.status).toBe(1);
  });

  const STARTED = ran('success', 'workflow_dispatch');

  it('passes over a held run where another decides', () => {
    expect(lookAtAll([{ n: 9, runs: [HELD, STARTED] }]).calls).toEqual(mergedNumber(9));
  });

  it.each([
    { name: 'no run', runs: [] },
    { name: 'a held run alone', runs: [HELD] },
  ])('gives a head with $name one', ({ runs }) => {
    const result = lookAtAll([{ n: 9, runs }, { n: 8 }]);
    expect(result.calls).toEqual(['gh workflow run ci.yml --ref fix/9', ...mergedNumber(8)]);
    expect(result.status).toBe(0);
  });

  it('waits for the run beside a held one', () => {
    const running = lookAtAll([{ n: 9, runs: [HELD, ran(null, 'workflow_dispatch')] }]);
    expect(running.calls).toEqual([]);
    expect(running.summary).toContain('its CI run has not finished');
  });

  it.each([
    { name: 'last', runs: [STARTED, ran('failure')] },
    { name: 'first', runs: [ran('failure'), STARTED] },
  ])('counts a failed pull_request run before one started by hand, listed $name', ({ runs }) => {
    const result = lookAtAll([{ n: 9, runs }]);
    expect(result.calls).toEqual([]);
    expect(result.summary).toContain('its latest CI run did not pass');
  });

  it('counts a passed pull_request run before a failed one started by hand', () => {
    expect(
      lookAtAll([{ n: 9, runs: [ran('failure', 'workflow_dispatch'), ran('success')] }]).calls,
    ).toEqual(mergedNumber(9));
  });

  it('does nothing when none is open, and fails when they cannot be listed', () => {
    const none = lookAtAll([]);
    expect(none.calls).toEqual([]);
    expect(none.summary).toBe('');
    expect(none.status).toBe(0);
    const unread = lookAtAll([{ n: 9 }], { 'pr list': 'fail' });
    expect(unread.calls).toEqual([]);
    expect(unread.status).toBe(1);
  });

  it('looks at more than the 30 that gh lists by itself', () => {
    const open = Array.from({ length: 35 }, (_, i) => ({ n: 135 - i, runs: [ran(null)] }));
    const result = lookAtAll(open);
    expect(result.summary.trimEnd().split('\n')).toHaveLength(35);
    expect(result.summary).toContain('Pull request 101 at sha-101');
  });
});
