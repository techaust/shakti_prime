import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tempDir } from './harness';

// TC4 the release workflow (docs/03-roadmap-appendix/phase5.md §9.2): the signing key is used in a
// job of its own, in the owner's environment, that installs nothing and signs only a tag of a
// commit on main; the build runs with no secret and the release with no key. The workflow runs on
// GitHub, so these tests read its text and run its shell checks with the values a run would give
// them; only a real tag proves the environment, its approval and the artifact's passage.

const root = fileURLToPath(new URL('../../../', import.meta.url));
const WORKFLOW = readFileSync(join(root, '.github/workflows/tally-connector-release.yml'), 'utf8');

/** The lines of a job, from `  <name>:` to the next job. */
function job(name: string): string {
  const lines = WORKFLOW.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  expect(start).toBeGreaterThan(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}[a-z-]+:$/.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/** The script of the step named `name` in `text`: its `run: |` block, without its indentation. */
function script(text: string, name: string): string {
  const lines = text.split('\n');
  const step = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  expect(step).toBeGreaterThanOrEqual(0);
  const run = lines.findIndex((line, i) => i > step && line.trim() === 'run: |');
  const indent = (lines[run + 1] ?? '').search(/\S/);
  const body: string[] = [];
  for (const line of lines.slice(run + 1)) {
    if (line.trim() !== '' && line.search(/\S/) < indent) break;
    body.push(line.slice(indent));
  }
  return body.join('\n');
}

/** Runs a step's script as GitHub does (`bash -e`) in `cwd`, with only PATH from this machine. */
function bash(
  code: string,
  env: Record<string, string>,
  cwd?: string,
): { status: number | null; stdout: string } {
  const result = spawnSync('bash', ['-e', '-c', code], {
    cwd,
    env: { PATH: process.env.PATH, ...env },
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout };
}

/** Git with a fixed author, so the commits need no configuration of this machine. */
function git(cwd: string, ...args: string[]): string {
  const result = spawnSync(
    'git',
    ['-c', 'user.name=Release test', '-c', 'user.email=release@example.invalid', ...args],
    { cwd, encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

describe('the release workflow', () => {
  it('runs on a tally-connector-v tag only, with no permissions unless a job names them', () => {
    expect(WORKFLOW).toMatch(/^on:\n {2}push:\n {4}tags: \['tally-connector-v\*'\]\n\n/m);
    expect(WORKFLOW).toMatch(/^permissions: \{\}$/m);
    expect(
      [...WORKFLOW.slice(WORKFLOW.indexOf('\njobs:\n')).matchAll(/^ {2}([a-z-]+):$/gm)].map(
        (m) => m[1],
      ),
    ).toEqual(['build', 'sign', 'release']);
  });

  it('reads the signing key only in the sign job, in the owner’s environment', () => {
    expect(job('sign')).toContain('\n    environment: tally-connector-release\n');
    for (const other of ['build', 'release']) {
      expect(job(other)).not.toContain('secrets.');
      expect(job(other)).not.toContain('environment:');
    }
    // Only the two steps that need it: the check that it is set, and the signing.
    expect(job('sign').split('secrets.TALLY_CONNECTOR_SIGNING_KEY').length - 1).toBe(2);
  });

  it('installs nothing where the key is, and writes nothing to the repository from there', () => {
    const sign = job('sign');
    expect(sign).not.toMatch(/pnpm|npm |npx|yarn|action-setup|upload-artifact|cache/);
    expect(sign).toMatch(/permissions:\n {6}contents: read\n(?: {6}#.*\n)* {6}actions: read\n/);
    expect(job('build')).toMatch(/permissions:\n {6}contents: read\n {4}steps:/);
    // Write access only where the release is made, after the signing.
    expect(WORKFLOW.split('contents: write').length - 1).toBe(1);
    expect(job('release')).toContain('contents: write');
    expect(job('release')).toContain('needs: sign');
    expect(sign).toContain('needs: build');
  });

  it('keeps no credentials after a checkout, and pins every action by its commit', () => {
    const checkouts = WORKFLOW.split('uses: actions/checkout@').length - 1;
    expect(checkouts).toBe(2);
    expect(WORKFLOW.split('persist-credentials: false').length - 1).toBe(checkouts);
    const uses = [...WORKFLOW.matchAll(/uses: (\S+)/g)].map((m) => m[1] ?? '');
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) expect(action).toMatch(/^[\w-]+\/[\w-]+@[0-9a-f]{40}$/);
  });

  it('attaches only the file signed', () => {
    const release = job('release');
    expect(release).toContain('sha256sum dist/shakti-tally-connector.exe');
    expect(release).toContain('--verify-tag');
    expect(release).toContain('- Check code: ');
  });
});

describe.skipIf(process.platform === 'win32')(
  'the release workflow’s checks, as a run gives them',
  () => {
    let dir: { dir: string; remove: () => void };
    let onMain: string;
    let offMain: string;

    beforeEach(() => {
      dir = tempDir();
      // A repository as the checkout leaves it: main's history as origin/main, and a commit elsewhere.
      git(dir.dir, 'init', '-q', '-b', 'main');
      git(dir.dir, 'commit', '-q', '--allow-empty', '-m', 'one');
      onMain = git(dir.dir, 'rev-parse', 'HEAD');
      git(dir.dir, 'checkout', '-q', '-b', 'side');
      git(dir.dir, 'commit', '-q', '--allow-empty', '-m', 'elsewhere');
      offMain = git(dir.dir, 'rev-parse', 'HEAD');
      git(dir.dir, 'checkout', '-q', 'main');
      git(dir.dir, 'commit', '-q', '--allow-empty', '-m', 'two');
      git(dir.dir, 'update-ref', 'refs/remotes/origin/main', 'main');
    });

    afterEach(() => {
      dir.remove();
    });

    it.each(['build', 'sign'])('%s signs or builds only a tag of a commit on main', (name) => {
      const check = script(job(name), 'The tag is on main');
      const tag = { GITHUB_REF_NAME: 'tally-connector-v0.2.0' };
      expect(bash(check, { ...tag, GITHUB_SHA: onMain }, dir.dir).status).toBe(0);
      const refused = bash(check, { ...tag, GITHUB_SHA: offMain }, dir.dir);
      expect(refused.status).toBe(1);
      expect(refused.stdout).toContain(
        'The tag tally-connector-v0.2.0 is not on a commit of main, so nothing is',
      );
    });

    it('stops with a plain sentence when the secret is not in the environment', () => {
      const check = script(job('sign'), 'The signing key is set');
      for (const missing of ['', '  \n ']) {
        const result = bash(check, { TALLY_CONNECTOR_SIGNING_KEY: missing });
        expect(result.status).toBe(1);
        expect(result.stdout).toContain(
          'the secret TALLY_CONNECTOR_SIGNING_KEY is not set in the environment tally-connector-release',
        );
      }
      expect(bash(check, { TALLY_CONNECTOR_SIGNING_KEY: 'a key' }).status).toBe(0);
    });

    it('signs nothing while the environment has no required reviewer, or cannot be read', () => {
      // `gh api` stands in as a shell function: it answers what its filter would have given.
      const fake = 'gh() { [ -n "$FAKE_REVIEWERS" ] || return 1; echo "$FAKE_REVIEWERS"; }\n';
      const check = fake + script(job('sign'), 'The environment asks the owner first');
      const env = { REPO: 'techaust/shakti_prime', GH_TOKEN: 'none' };
      expect(bash(check, { ...env, FAKE_REVIEWERS: '1' }).status).toBe(0);
      const none = bash(check, { ...env, FAKE_REVIEWERS: '0' });
      expect(none.status).toBe(1);
      expect(none.stdout).toContain('has no required reviewer');
      const unread = bash(check, { ...env, FAKE_REVIEWERS: '' });
      expect(unread.status).toBe(1);
      expect(unread.stdout).toContain('could not be read');
    });
  },
);
