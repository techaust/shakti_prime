import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// G6 point 5: the merge workflow merges a pull request that changes a path the agents' live evals
// watch only once an `Agent evals` run on its head passed. Its rule is jq, run here on recorded
// answers with the machine's own `jq`; nothing reaches GitHub.

const root = fileURLToPath(new URL('../../../', import.meta.url));
const AUTOMERGE = readFileSync(`${root}.github/workflows/automerge.yml`, 'utf8');
const EVALS = readFileSync(`${root}.github/workflows/agent-evals.yml`, 'utf8');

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

const MERGE_RULE = `${block(AUTOMERGE, 'CHECKS_PATH:')} ${block(AUTOMERGE, 'MERGE_RULE:')}`;
const EVAL_PATHS = block(AUTOMERGE, 'EVAL_PATHS:');

/** The `pull_request` paths of agent-evals.yml, in order. */
function watchedPaths(): string[] {
  const lines = EVALS.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'paths:');
  expect(start).toBeGreaterThan(0);
  const paths: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('#')) continue;
    const item = /^- '([^']+)'$/.exec(trimmed);
    if (item?.[1] === undefined) break;
    paths.push(item[1]);
  }
  return paths;
}

/** A GitHub path filter as the regular expression EVAL_PATHS writes for it. */
function globAsRegex(glob: string): string {
  let out = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const ch = glob.charAt(i);
    if (glob.startsWith('**/', i)) {
      out += '(.+/)?';
      i += 2;
    } else if (ch === '*') out += '[^/]*';
    else if (ch === '.') out += '\\.';
    else out += ch;
  }
  return `${out}$`;
}

/** Where `jq` is missing (Git Bash on Windows has none), these cases run in CI only. */
const noJq = spawnSync('jq', ['--version']).status !== 0 && process.env.CI !== 'true';

function jq(program: string, args: string[]): string {
  const result = spawnSync('jq', ['-n', '-r', ...args, program], { encoding: 'utf8' });
  expect(result.stderr).toBe('');
  return result.stdout.trim();
}

const files = (...names: string[]) => names.map((filename) => ({ filename }));

function touchesEvals(names: string[]): boolean {
  return jq(EVAL_PATHS, ['--argjson', 'files', JSON.stringify(files(...names))]) === 'true';
}

const TESTED = 'head-sha';

function decide(scene: {
  files: string[];
  labels?: string[];
  behind?: number;
  evals: 'none' | 'running' | 'passed' | 'failed';
}): string {
  const changed = files(...scene.files);
  const pr = {
    number: 7,
    state: 'OPEN',
    isDraft: false,
    baseRefName: 'main',
    isCrossRepository: false,
    labels: (scene.labels ?? []).map((name) => ({ name })),
    headRefOid: TESTED,
    headRefName: 'feat/x',
    author: { login: 'techaust' },
    title: 'feat: x',
  };
  const evaled = touchesEvals(scene.files);
  return jq(MERGE_RULE, [
    '--argjson',
    'pr',
    JSON.stringify(pr),
    '--argjson',
    'files',
    JSON.stringify(changed),
    '--argjson',
    'scripts',
    '[]',
    '--argjson',
    'whole',
    'true',
    '--arg',
    'ci',
    'passed',
    '--arg',
    'tested',
    TESTED,
    '--argjson',
    'moved',
    'false',
    '--argjson',
    'behind',
    String(scene.behind ?? 0),
    '--argjson',
    'evaled',
    String(evaled),
    '--arg',
    'evals',
    evaled ? scene.evals : 'none',
  ]);
}

describe('the paths the agents’ live evals watch', () => {
  it('are agent-evals.yml’s pull_request paths, in the same order', () => {
    const regexes = [...EVAL_PATHS.matchAll(/test\(("(?:[^"\\]|\\.)*")\)/g)].map(
      (m) => JSON.parse(m[1] ?? '""') as string,
    );
    expect(regexes).toEqual(watchedPaths().map(globAsRegex));
    expect(regexes.length).toBeGreaterThanOrEqual(12);
  });

  it('name the seven agents’ prompts, sets and scripts, Voice Command’s tools, the eval rule and the workflow (G6)', () => {
    expect(watchedPaths()).toEqual(
      expect.arrayContaining([
        'apps/voice-agent/src/prompts.ts',
        'apps/voice-agent/src/command-sets.ts',
        'apps/voice-agent/scripts/eval-*.ts',
        'packages/voice/src/claude-stream.ts',
        'packages/contracts/src/agent-evals.ts',
        'packages/contracts/src/commands/voice/commands.ts',
        'apps/voice-agent/src/responders.ts',
        '.github/workflows/agent-evals.yml',
      ]),
    );
  });
});

describe.skipIf(noJq)('the merge rule on the agents’ live evals (G6)', () => {
  it('finds a pull request that changes a watched path, by its name or the name it had', () => {
    expect(touchesEvals(['packages/domain/src/ai/sizing/prompt.ts'])).toBe(true);
    expect(touchesEvals(['packages/domain/src/ai/prompt.ts'])).toBe(true);
    expect(touchesEvals(['apps/voice-agent/src/prompts.ts'])).toBe(true);
    expect(touchesEvals(['packages/domain/tests/fixtures/chief-sets.ts'])).toBe(true);
    expect(touchesEvals(['apps/voice-agent/scripts/eval-command.ts'])).toBe(true);
    expect(touchesEvals(['apps/voice-agent/src/responders.ts'])).toBe(true);
    expect(touchesEvals(['packages/contracts/src/commands/voice/commands.ts'])).toBe(true);
    expect(touchesEvals(['packages/domain/src/ai/sizing/filter.ts'])).toBe(false);
    expect(touchesEvals(['apps/voice-agent/src/main.ts'])).toBe(false);
    expect(touchesEvals(['packages/contracts/src/commands/voice/sessions.ts'])).toBe(false);
    expect(touchesEvals(['packages/domain/tests/fixtures/ask-data.ts'])).toBe(false);
    const renamed = [
      { filename: 'docs/x.md', previous_filename: 'apps/voice-agent/src/prompts.ts' },
    ];
    expect(jq(EVAL_PATHS, ['--argjson', 'files', JSON.stringify(renamed)])).toBe('true');
  });

  it('merges a prompt change, with the owner’s checks-ok, only once its live evals passed on the head', () => {
    const prompt = { files: ['apps/voice-agent/src/prompts.ts'], labels: ['checks-ok'] };
    expect(decide({ ...prompt, evals: 'passed' })).toBe('merge');
    for (const evals of ['none', 'running', 'failed'] as const) {
      expect(decide({ ...prompt, evals })).toBe(
        `skip: waits for the agents' live evals (its Agent evals run: ${evals})`,
      );
    }
  });

  it('still waits for the owner’s checks-ok first where the path is a checks file', () => {
    const sets = { files: ['packages/domain/tests/fixtures/sizing-sets.ts'] };
    expect(decide({ ...sets, evals: 'passed' })).toMatch(/^skip: changes the checks/);
    for (const path of [
      'packages/contracts/src/agent-evals.ts',
      'apps/voice-agent/scripts/eval-command.ts',
      'apps/voice-agent/src/command-sets.ts',
      'apps/voice-agent/src/prompts.ts',
      'packages/voice/src/claude-stream.ts',
      'packages/contracts/src/commands/voice/commands.ts',
      'apps/voice-agent/src/responders.ts',
      'packages/domain/src/ai/default-model.ts',
    ]) {
      expect({ path, decision: decide({ files: [path], evals: 'passed' }) }).toEqual({
        path,
        decision: `skip: changes the checks (${path}); waits for the owner's checks-ok label`,
      });
    }
    expect(decide({ ...sets, labels: ['checks-ok'], evals: 'running' })).toBe(
      "skip: waits for the agents' live evals (its Agent evals run: running)",
    );
    expect(decide({ ...sets, labels: ['checks-ok'], evals: 'passed' })).toBe('merge');
  });

  it('takes main into a branch behind it first, whatever its live evals', () => {
    const prompt = { files: ['apps/voice-agent/src/prompts.ts'], labels: ['checks-ok'] };
    expect(decide({ ...prompt, behind: 2, evals: 'passed' })).toBe('update');
    expect(decide({ ...prompt, behind: 2, evals: 'none' })).toBe('update');
  });

  it('merges a pull request that changes no watched path on CI alone', () => {
    expect(decide({ files: ['apps/web/src/nav.ts'], evals: 'none' })).toBe('merge');
  });

  it('starts the live evals when it takes main into such a branch, and on a head with none', () => {
    const step = block(AUTOMERGE, 'run:');
    expect(step).toContain('gh workflow run agent-evals.yml --ref "$1"');
    expect(step).toContain(
      'if [ "$evaled" = true ] && [ "$ci" = passed ]; then start_evals "$branch"; fi',
    );
    expect(step).toContain(`"skip: waits for the agents' live evals (its Agent evals run: none)")`);
    expect(AUTOMERGE).toContain('workflows: [CI, Agent evals]');
  });
});
