import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AMPLIFY_VARIABLES, SECRET_VARIABLES } from './config/hosted-secrets';

// The ways into production (G1; docs/14-reviews/2026-09-audit.md M45): the migrate workflow's
// production choice and the release workflow both wait for the owner in the GitHub environment
// `production`, run from main only and reach the production project alone. The workflows run on
// GitHub, so these tests read their text and run their shell steps with the values a run would
// give them.

const root = fileURLToPath(new URL('../../../', import.meta.url));
// Line breaks as written in the repository: `.gitattributes` checks the PowerShell scripts out with
// CRLF on every machine, CI's Linux runner included.
const read = (path: string): string =>
  readFileSync(`${root}${path}`, 'utf8').replace(/\r\n/g, '\n');
const MIGRATE = read('.github/workflows/migrate.yml');
const RELEASE = read('.github/workflows/release.yml');
const ACTION = read('.github/actions/migrate-database/action.yml');
// A Supabase project's reference as the environments' variable gives it; no file names a real one.
const PROJECT_REF = 'abcdefghijklmnopqrst';
// The deleted projects' references (dev, staging, production), which no workflow names again.
const DELETED_REFS = ['pgjwtygifnwxdkzdjsup', 'azydxxvlboivablvvojp', 'ifnoytyhnedgiyhxxhhu'];

/** The lines of a job, from `  <name>:` to the next job. */
function job(workflow: string, name: string): string {
  const lines = workflow.split('\n');
  const start = lines.indexOf(`  ${name}:`);
  expect(start).toBeGreaterThan(0);
  const end = lines.findIndex((line, i) => i > start && /^ {2}[a-z-]+:$/.test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/** The script of the step named `name`: its `run: |` block, without its indentation. */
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

/** The lines of the step named `name`, to the next step. */
function step(text: string, name: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === `- name: ${name}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const indent = (lines[start] ?? '').search(/\S/);
  const end = lines.findIndex(
    (line, i) =>
      i > start &&
      line.trim() !== '' &&
      line.search(/\S/) <= indent &&
      !line.trim().startsWith('#'),
  );
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/** Runs a step's script as GitHub does (`bash -e`); `stdout` is what it printed. */
// On Windows, GNU tar reads a drive path (`C:/…`) as a remote host; GitHub's Linux runner has none.
const LOCAL_TAR: Record<string, string> =
  process.platform === 'win32' ? { TAR_OPTIONS: '--force-local' } : {};

function run(code: string, env: Record<string, string>): { status: number | null; stdout: string } {
  // Only PATH from this machine (and tar's local-path switch on Windows), so no variable of the
  // test run reaches the step.
  const given: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    ...LOCAL_TAR,
    ...env,
  };
  const result = spawnSync('bash', ['-e', '-c', code], {
    env: given as NodeJS.ProcessEnv,
    encoding: 'utf8',
  });
  return { status: result.status, stdout: result.stdout };
}

function bash(code: string, env: Record<string, string>): number | null {
  return run(code, env).status;
}

const SHA = '485a43eb0c1f6d2e9b7a3c5d8e1f2a4b6c9d0e7f';
const EARLIER = 'ad0e3d2e0a1b2c3d4e5f60718293a4b5c6d7e8f9';
const OLDER = 'fe9d5fff0a1b2c3d4e5f60718293a4b5c6d7e8f9';
const STRAY = '93d9ceaf0a1b2c3d4e5f60718293a4b5c6d7e8f9';

/**
 * Stand-ins for `gh`, `curl`, `jq` and `sleep`, as shell functions ahead of a step's script, so no
 * case reaches GitHub or a site. `gh api <path>` answers what its filter would have given: the
 * migrate runs (`FAKE_RUNS`, "<id> <commit>" lines), whether a run migrated staging (the ids in
 * `FAKE_STAGED`), the comparison with `FAKE_BASE` (`FAKE_COMPARE`: its status, then anything more
 * the comparison holds, such as the number of files changed; a `.status` filter gets the status
 * alone), the git tree of `packages/db/migrations` at a commit (`FAKE_TREES`, "<commit> <tree>"
 * lines; for a commit not listed, GitHub's error body on stdout and a failure, as `gh` gives) and
 * the release tags' commits (`FAKE_TAGS`). `curl` prints `FAKE_SERVED`, with
 * the HTTP status `FAKE_STATUS`; the ready address answers `FAKE_READY`; `jq` passes it on.
 */
const FAKES = [
  'gh() {',
  '  case "$2" in',
  `    */actions/workflows/migrate.yml/runs*) printf '%s\\n' "$FAKE_RUNS" ;;`,
  '    */actions/runs/*/jobs)',
  '      id=$(basename "$(dirname "$2")")',
  '      case " $FAKE_STAGED " in *" $id "*) echo 1 ;; *) echo 0 ;; esac ;;',
  '    */compare/*)',
  '      [ "$2" = "repos/$REPO/compare/$FAKE_BASE...$SHA" ] || return 1',
  '      if [ "$3 $4" = "--jq .status" ]; then echo "${FAKE_COMPARE%% *}"; else echo "$FAKE_COMPARE"; fi ;;',
  '    */contents/packages/db\\?ref=*)',
  '      while read -r commit tree; do',
  '        if [ -n "$commit" ] && [ "$2" = "repos/$REPO/contents/packages/db?ref=$commit" ]; then',
  '          echo "$tree"',
  '          return 0',
  '        fi',
  '      done <<< "$FAKE_TREES"',
  `      echo '{"message":"No commit found for the ref","status":"404"}'`,
  '      return 1 ;;',
  `    */matching-refs/tags/release-) printf '%s\\n' "$FAKE_TAGS" ;;`,
  '    *) return 1 ;;',
  '  esac',
  '}',
  // As curl does: an answer of 400 or more is thrown away, and fails, only when `-f` asks for it.
  'curl() {',
  '  case "$*" in */health/ready*) [ "${FAKE_READY:-200}" -lt 400 ] || return 22; return 0 ;; esac',
  '  if [ "${FAKE_STATUS:-200}" -ge 400 ]; then case "$1" in -*f*) return 22 ;; esac; fi',
  `  printf '%s' "$FAKE_SERVED"`,
  '}',
  'jq() { cat; }',
  'sleep() { :; }',
].join('\n');

/** A step's script with the stand-ins ahead of it. */
const faked = (text: string, name: string): string => `${FAKES}\n${script(text, name)}`;

/** A workflow's text without its comments. */
const uncommented = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n');

/** The events that start a workflow: the names under its `on:`. */
function startedBy(workflow: string): string[] {
  const lines = uncommented(workflow).split('\n');
  const from = lines.findIndex((line) => line.startsWith('on:'));
  // `on: push` and `on: [push]` name them on the line itself.
  const found = [lines[from]?.slice('on:'.length).trim() ?? ''].filter((rest) => rest !== '');
  for (const line of lines.slice(from + 1)) {
    if (/^\S/.test(line)) break;
    const name = /^ {2}(\S+):/.exec(line)?.[1];
    if (name !== undefined) found.push(name);
  }
  return found;
}

/** Every `permissions:` of a workflow, its own and its jobs', each with what it grants. */
const rights = (workflow: string): string[] =>
  [...uncommented(workflow).matchAll(/^( *)permissions:(.*(?:\n\1 {2}.*)*)/gm)].map((found) =>
    (found[2] ?? '').trim().replace(/\s*\n\s*/g, ', '),
  );

/** Every action a workflow uses that is not the repository's own and not pinned by its commit. */
const unpinned = (workflow: string): string[] =>
  [...uncommented(workflow).matchAll(/uses: (.+)$/gm)]
    .map((found) => found[1] ?? '')
    .filter(
      (used) =>
        !used.startsWith('./') &&
        !/^[\w.-]+(?:\/[\w.-]+)+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(used),
    );

describe('the workflows that reach production', () => {
  it.each([
    ['migrate.yml', ['contents: read']],
    ['load-test.yml', ['contents: read']],
    [
      'release.yml',
      [
        '{}',
        'actions: read, contents: read',
        'contents: read, id-token: write',
        'contents: read',
        'contents: write, id-token: write',
      ],
    ],
  ])('%s is started by hand alone, holds no more rights and pins its actions', (name, held) => {
    const workflow = read(`.github/workflows/${name}`);
    expect(startedBy(workflow)).toEqual(['workflow_dispatch']);
    expect(rights(workflow)).toEqual(held);
    expect(workflow).toContain('uses: actions/checkout@');
    expect(unpinned(workflow)).toEqual([]);
  });

  it('the migration action they run pins its own', () => {
    expect(unpinned(ACTION)).toEqual([]);
  });
});

describe('the migrate workflow', () => {
  it('offers no environment: production is the one hosted database there is', () => {
    const inputs = MIGRATE.slice(MIGRATE.indexOf('inputs:'), MIGRATE.indexOf('permissions:'));
    expect([...inputs.matchAll(/^ {6}(\w+):$/gm)].map((m) => m[1])).toEqual([
      'seed',
      'rotate_passwords',
    ]);
    expect([...MIGRATE.matchAll(/^ {4}environment: (.+)$/gm)].map((m) => m[1])).toEqual([
      'production',
    ]);
    const jobs = MIGRATE.slice(MIGRATE.indexOf('\njobs:'));
    expect([...jobs.matchAll(/^ {2}([a-z-]+):$/gm)].map((m) => m[1])).toEqual([
      'guard',
      'migrate-production',
    ]);
    expect(MIGRATE).not.toMatch(/preview/i);
  });

  it('refuses any ref but main before production asks for approval', () => {
    const guard = script(MIGRATE, 'Only from main');
    expect(bash(guard, { REF: 'refs/heads/main' })).toBe(0);
    for (const ref of ['refs/heads/feat/g1-production', 'refs/tags/release-1', '']) {
      expect(bash(guard, { REF: ref })).toBe(1);
    }
    expect(job(MIGRATE, 'migrate-production')).toContain('needs: guard');
  });

  it('migrates production in its own environment, with its own secrets and project', () => {
    const production = job(MIGRATE, 'migrate-production');
    expect(production).toContain("if: github.ref == 'refs/heads/main'");
    expect(production).toMatch(/\n {4}environment: production\n/);
    expect(production).toContain('group: production');
    for (const each of [production]) {
      expect(each).toContain('project-ref: ${{ vars.SUPABASE_PROJECT_REF }}');
      for (const name of [
        'DATABASE_URL_MIGRATOR',
        'APP_USER_PASSWORD',
        'AUTH_SERVICE_PASSWORD',
        'OUTBOX_PUBLISHER_PASSWORD',
        'DATABASE_CA_CERT',
        'APP_READER_PASSWORD',
        'WEBHOOK_RECEIVER_PASSWORD',
      ]) {
        expect(each).toContain(`\${{ secrets.${name} }}`);
      }
      expect(each).toContain('rotate-passwords: ${{ inputs.rotate_passwords }}');
      expect(each).not.toContain('format(');
    }
    // No project is written in a workflow or the action: each environment's variable names it.
    for (const text of [MIGRATE, RELEASE, ACTION]) {
      expect(text).not.toMatch(/project-ref: [a-z]{20}\b/);
      for (const ref of DELETED_REFS) expect(text).not.toContain(ref);
      expect(text).not.toMatch(/(?<!\/)\bdev\b|\bstaging\b/);
    }
    // The backup login's password is never in GitHub: the owner's script sets it (deploy §1).
    for (const text of [MIGRATE, ACTION]) expect(text).not.toMatch(/backup/i);
    // A release asks for the name of the copy made before it, never for the login that makes it.
    expect(RELEASE).not.toMatch(/app_backup|secrets\.\w*backup|backup-database/i);
  });

  it('migrates production only to the commit its newest release tagged, never past it', () => {
    const step = faked(MIGRATE, 'The commit production was released at');
    const folder = mkdtempSync(join(tmpdir(), 'migrate-'));
    try {
      const output = join(folder, 'output').replaceAll('\\', '/');
      // `SHA` is main here, the comparison's other end.
      const given = {
        REPO: 'techaust/shakti_prime',
        SHA: 'main',
        GITHUB_OUTPUT: output,
        // Numbered, not ordered by name: release-10 is newer than release-9.
        FAKE_TAGS: [
          `refs/tags/release-9 ${OLDER}`,
          `refs/tags/release-10 ${EARLIER}`,
          `refs/tags/release-2 ${STRAY}`,
          `refs/tags/release-x ${SHA}`,
          `refs/tags/release-11-old ${SHA}`,
        ].join('\n'),
        FAKE_BASE: EARLIER,
        FAKE_COMPARE: 'ahead',
      };
      const released = run(step, given);
      expect(released.status).toBe(0);
      expect(readFileSync(output, 'utf8')).toBe(`sha=${EARLIER}\n`);
      expect(released.stdout).toContain(`Production runs ${EARLIER} (release-10)`);
      expect(bash(step, { ...given, FAKE_COMPARE: 'identical' })).toBe(0);
      // No release yet, a release tag off main, or no answer from GitHub.
      const none = run(step, { ...given, FAKE_TAGS: '' });
      expect(none.status).toBe(1);
      expect(none.stdout).toContain('Production has had no release yet');
      expect(bash(step, { ...given, FAKE_COMPARE: 'diverged' })).toBe(1);
      expect(bash(step, { ...given, FAKE_COMPARE: 'behind' })).toBe(1);
      expect(bash(step, { ...given, FAKE_BASE: OLDER })).toBe(1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
    const production = job(MIGRATE, 'migrate-production');
    expect(production).toContain('ref: ${{ steps.released.outputs.sha }}');
    expect(production.indexOf('The commit production was released at')).toBeLessThan(
      production.indexOf('uses: actions/checkout@'),
    );
    // Seven runs of the step, each a shell, which is slow on Windows under load.
  }, 30_000);

  it('keeps no credentials after a checkout', () => {
    for (const text of [MIGRATE, RELEASE]) {
      const checkouts = text.split('uses: actions/checkout@').length - 1;
      expect(checkouts).toBeGreaterThan(0);
      expect(text.split('persist-credentials: false').length - 1).toBe(checkouts);
    }
  });
});

describe('the migration action', () => {
  const check = script(ACTION, 'Secrets present and for this project');
  const secrets = {
    APP_USER_PASSWORD: 'value',
    AUTH_SERVICE_PASSWORD: 'value',
    OUTBOX_PUBLISHER_PASSWORD: 'value',
    DATABASE_CA_CERT: 'value',
    ENVIRONMENT: 'production',
    PROJECT_REF,
  };

  it("accepts the project's session pooler and direct addresses", () => {
    for (const url of [
      `postgresql://postgres.${PROJECT_REF}:value@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`,
      `postgresql://postgres:value@db.${PROJECT_REF}.supabase.co:5432/postgres`,
    ]) {
      expect(bash(check, { ...secrets, DATABASE_URL_MIGRATOR: url })).toBe(0);
    }
  });

  it("refuses another project's address, a missing secret and a missing project", () => {
    const other =
      'postgresql://postgres.zyxwvutsrqponmlkjihg:value@aws-1-ap-south-1.pooler.supabase.com:5432/postgres';
    const refused = run(check, { ...secrets, DATABASE_URL_MIGRATOR: other });
    expect(refused.status).toBe(1);
    expect(refused.stdout).toContain(
      "The production environment's DATABASE_URL_MIGRATOR does not point at its Supabase project.",
    );
    const good = `postgresql://postgres.${PROJECT_REF}:value@aws-1-ap-south-1.pooler.supabase.com:5432/postgres`;
    expect(bash(check, { ...secrets, DATABASE_URL_MIGRATOR: good, DATABASE_CA_CERT: '' })).toBe(1);
    const unnamed = run(check, { ...secrets, DATABASE_URL_MIGRATOR: good, PROJECT_REF: '' });
    expect(unnamed.status).toBe(1);
    expect(unnamed.stdout).toContain('variable SUPABASE_PROJECT_REF does not name');
    expect(bash(check, { ...secrets, DATABASE_URL_MIGRATOR: '' })).toBe(1);
  });

  it('migrates, verifies and seeds, in that order', () => {
    const order = ['pnpm db:migrate', 'pnpm db:verify', 'pnpm db:seed'].map((c) =>
      ACTION.indexOf(c),
    );
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // The install runs with no secret in its environment.
    const install = ACTION.indexOf('pnpm install --frozen-lockfile');
    expect(ACTION.slice(install, ACTION.indexOf('- name: Migrate'))).not.toContain('inputs.');
  });

  it('restores no Actions cache into a job that holds a database password', () => {
    expect(ACTION).toContain('package-manager-cache: false');
    expect(ACTION).not.toMatch(/\n\s*cache:/);
    expect(ACTION).not.toContain('actions/cache');
  });
});

describe('the copy before a release', () => {
  const NAME = 'A copy made just before this release';
  const folder = mkdtempSync(join(tmpdir(), 'release-'));
  const summary = join(folder, 'summary').replaceAll('\\', '/');
  afterAll(() => {
    rmSync(folder, { recursive: true, force: true });
  });
  /** The line a copy's build prints, made so many minutes ago. */
  const line = (minutes: number, place = 'production') => {
    const at = new Date(Date.now() - minutes * 60_000).toISOString();
    const stamp = `${at.slice(0, 19).replace(/[-:]/g, '')}Z`;
    return `Kept backups/${place}/${at.slice(0, 10).replaceAll('-', '/')}/${stamp}-41.dump, version aVersion.1 (SHA-256 ${'0'.repeat(64)}), the data of 229 tables, 1.2M.`;
  };
  const given = (BACKUP: string, FAKE_TAGS = `refs/tags/release-1 ${SHA}`) => ({
    REPO: 'techaust/shakti_prime',
    GITHUB_STEP_SUMMARY: summary,
    BACKUP,
    FAKE_TAGS,
  });
  const check = faked(RELEASE, NAME);

  it('is a required input that reaches the shell as a variable, checked before any approval', () => {
    expect(RELEASE).toMatch(
      /\n {6}backup:\n {8}description: [^\n]+\n {8}type: string\n {8}required: true\n/,
    );
    expect(job(RELEASE, 'check')).toContain(NAME);
    expect(step(RELEASE, NAME)).toContain('BACKUP: ${{ inputs.backup }}');
    expect(check).not.toContain('${{');
    expect(RELEASE.split('inputs.backup').length - 1).toBe(2);
  });

  // The approval of the migration can come a day after the first look, and so can the failed job
  // run again: the copy, kept about a day, may be gone by then.
  it('is looked at again just before the migration, by the same script', () => {
    const AGAIN = 'The copy is still from just before this release';
    const build = job(RELEASE, 'build');
    expect(script(build, AGAIN).trimEnd()).toBe(script(RELEASE, NAME).trimEnd());
    expect(step(build, AGAIN)).toContain('BACKUP: ${{ inputs.backup }}');
    const steps = build.split('\n').filter((text) => /^ {6}- /.test(text));
    expect(steps.slice(-2)).toEqual([
      `      - name: ${AGAIN}`,
      '      - uses: ./.github/actions/migrate-database',
    ]);
    // What the first look took is refused by the second when the approval came too late.
    const typed = line(0);
    const later = faked(build, AGAIN).replaceAll('date -u +%s', 'date -u -d "+3 hours" +%s');
    expect(bash(faked(RELEASE, NAME), given(typed))).toBe(0);
    expect(bash(faked(build, AGAIN), given(typed))).toBe(0);
    const late = run(later, given(typed));
    expect(late.status).toBe(1);
    expect(late.stdout).toContain('make a new one and start the release again');
  });

  it('takes the last line of a copy made within two hours, and writes it down', () => {
    for (const minutes of [0, 45, 118]) {
      const taken = run(check, given(line(minutes)));
      expect(taken.status, String(minutes)).toBe(0);
      expect(taken.stdout).toContain('The copy before this release: Kept backups/production/');
    }
    expect(readFileSync(summary, 'utf8')).toContain('Kept backups/production/');
  });

  it('refuses an older one, one of another place, and anything else that is typed', () => {
    for (const typed of [
      line(121),
      line(-10),
      line(5, 'local'),
      line(5).replace('Kept ', ''),
      line(5).replace(/SHA-256 0{10}/, 'SHA-256 '),
      '$(touch /tmp/never)',
      'None',
      '',
    ]) {
      expect(bash(check, given(typed)), typed).toBe(1);
    }
  });

  it('takes none for the first release alone', () => {
    expect(bash(check, given('none', ''))).toBe(0);
    expect(run(check, given('none')).stdout).toContain('Production has been released before');
    expect(bash(check, given('none'))).toBe(1);
  });
});

describe('the release workflow', () => {
  const check = job(RELEASE, 'check');
  const variables = job(RELEASE, 'variables');
  const build = job(RELEASE, 'build');
  const deploy = job(RELEASE, 'deploy');
  // The lines a job runs, without its comments.
  const runs = (text: string): string =>
    text
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('#'))
      .join('\n');
  /** Each mark found in `text`, in the order given. */
  const inOrder = (text: string, marks: string[]): void => {
    const at = marks.map((mark) => text.indexOf(mark));
    expect(
      marks.filter((_, i) => (at[i] ?? -1) < 0),
      'missing',
    ).toEqual([]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  };

  it('is started by hand only, with no permissions unless a job names them', () => {
    const triggers = RELEASE.slice(RELEASE.indexOf('\non:'), RELEASE.indexOf('\nrun-name:'));
    expect(triggers).toContain('workflow_dispatch:');
    expect(triggers).not.toMatch(/\n {2}(push|pull_request|schedule|workflow_run)/);
    expect(RELEASE).toContain('\npermissions: {}\n');
    expect(RELEASE).toContain('SITE: https://shaktiprime.com');
  });

  it('names no Supabase project, AWS account or role: the environment’s variables do', () => {
    expect(RELEASE).not.toContain(PROJECT_REF);
    expect(RELEASE).not.toMatch(/project-ref: [a-z]{20}\b/);
    expect(RELEASE).not.toMatch(/arn:aws:[a-z0-9-]*:[a-z0-9-]*:[0-9]{12}/);
    expect(RELEASE).not.toMatch(/\b[0-9]{12}\b/);
    expect(build).toContain('project-ref: ${{ vars.SUPABASE_PROJECT_REF }}');
    for (const signsIn of [variables, deploy]) {
      expect(signsIn).toContain('role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}');
    }
    expect(RELEASE).not.toMatch(/vercel/i);
  });

  it('stops before anything else when the environment lacks its project or its deploy role', () => {
    const check = script(RELEASE, 'The environment names its project and its deploy role');
    const good = {
      PROJECT_REF: 'abcdefghijklmnopqrst',
      ROLE: 'arn:aws:iam::123456789012:role/shakti-prime-github-deploy',
    };
    expect(bash(check, good)).toBe(0);
    for (const given of [
      { ...good, PROJECT_REF: '' },
      { ...good, PROJECT_REF: 'abc' },
      { ...good, ROLE: '' },
      { ...good, ROLE: 'arn:aws:iam::123456789012:role/shakti-prime-app-production' },
      { ...good, ROLE: 'arn:aws:iam::123456789012:user/shakti-prime-github-deploy' },
    ]) {
      expect(bash(check, given)).toBe(1);
    }
    // The first job after the owner's approval checks them, before it checks out or signs in.
    inOrder(variables, [
      '- name: The environment names its project and its deploy role',
      'uses: actions/checkout@',
      '- name: Sign in to AWS',
    ]);
  });

  it('refuses any ref but main before asking for approval', () => {
    const guard = script(RELEASE, 'Only from main');
    expect(bash(guard, { REF: 'refs/heads/main' })).toBe(0);
    expect(bash(guard, { REF: 'refs/heads/staging-copy' })).toBe(1);
    expect(check).not.toContain('environment:');
    expect(check).not.toContain('secrets.');
    expect(check).not.toContain('vars.');
  });

  it('changes production only in its environment, one release at a time, after the checks', () => {
    expect(variables).toContain('needs: check');
    expect(build).toContain('needs: variables');
    expect(deploy).toContain('needs: build');
    for (const changes of [variables, build, deploy]) {
      expect(changes).toMatch(/\n {4}environment:\n {6}name: production\n/);
      expect(changes).toContain("if: github.ref == 'refs/heads/main'");
    }
    // The whole run waits in one group, which the migrate workflow's production job shares.
    expect(RELEASE).toMatch(
      /\nconcurrency:\n {2}group: production\n {2}cancel-in-progress: false\n/,
    );
    expect(job(MIGRATE, 'migrate-production')).toMatch(/\n {6}group: production\n/);
    expect(RELEASE).not.toContain('cancel-in-progress: true');
    expect(RELEASE.split('uses: ./.github/actions/migrate-database').length - 1).toBe(1);
    expect(build).toContain('uses: ./.github/actions/migrate-database');
  });

  it('builds first, migrates once the build is kept, and deploys last', () => {
    inOrder(RELEASE, ['\n  check:\n', '\n  variables:\n', '\n  build:\n', '\n  deploy:\n']);
    inOrder(variables, [
      '- name: Main is still this commit',
      '- name: The environment names its project and its deploy role',
      'uses: actions/checkout@',
      '- name: Sign in to AWS',
      '- name: The AWS CLI',
      "- name: Production's variables",
      '- name: Keep the variables for the build',
    ]);
    inOrder(build, [
      'uses: actions/checkout@',
      'uses: pnpm/action-setup@',
      'uses: actions/setup-node@',
      '- name: Install',
      '- name: The variables',
      '- name: The OCR model',
      '- name: Build',
      '- name: The packed server is whole',
      '- name: Pack the build',
      '- name: Keep the build for the deploy',
      '- name: The copy is still from just before this release',
      'uses: ./.github/actions/migrate-database',
    ]);
    // The migration is the build job's last step.
    const steps = build.split('\n').filter((line) => /^ {6}- /.test(line));
    expect(steps.at(-1)).toBe('      - uses: ./.github/actions/migrate-database');
    inOrder(deploy, [
      '- name: What production serves now',
      'uses: actions/checkout@',
      '- name: The build',
      '- name: Unpack the build',
      '- name: Sign in to AWS',
      '- name: The AWS CLI',
      '- name: Deploy',
      '- name: Mark the commit as released',
      '- name: Production serves this commit',
      '- name: Production is ready',
    ]);
    expect(step(build, 'Install')).toContain('run: pnpm install --frozen-lockfile');
    expect(script(variables, "Production's variables")).toMatch(
      /^aws amplifygen3 var download --env production$/m,
    );
    expect(step(deploy, 'Deploy')).toContain(
      'run: aws amplifygen3 deploy --env production --prebuilt',
    );
    // The adapter installed with the lockfile, never whatever the registry has that day.
    expect(step(build, 'Build')).toMatch(/run: pnpm exec adapter-nextjs build$/m);
    const commands = RELEASE.split('\n').filter((line) => !line.trimStart().startsWith('#'));
    expect(commands.join('\n')).not.toMatch(/\bnpx\b/);
  });

  // Amplify's adapter packs a package only from the top of node_modules, and no link is deployed.
  it('lays the packages flat for the whole job that builds, and nowhere else', () => {
    expect(runs(build)).toMatch(/\n {4}env:\n {6}pnpm_config_node_linker: hoisted\n {4}steps:\n/);
    expect(runs(RELEASE).split('node_linker').length - 1).toBe(1);
    for (const other of [MIGRATE, ACTION, read('.github/workflows/ci.yml')]) {
      expect(other).not.toMatch(/node.?linker/i);
    }
    expect(read('pnpm-workspace.yaml')).not.toMatch(/nodeLinker/);
  });

  it('is built the same way before a release: on what it is made of, and once a day', () => {
    const REHEARSAL = read('.github/workflows/release-build.yml');
    const rehearsed = job(REHEARSAL, 'build');
    expect(rehearsed).toMatch(/\n {6}pnpm_config_node_linker: hoisted\n/);
    for (const name of ['Install', 'The OCR model', 'The packed server is whole']) {
      expect(runs(step(rehearsed, name)).trimEnd(), name).toBe(runs(step(build, name)).trimEnd());
    }
    expect(/run: (.+)/.exec(step(rehearsed, 'Build'))?.[1]).toBe(
      /run: (.+)/.exec(step(build, 'Build'))?.[1],
    );
    inOrder(rehearsed, [
      '- name: Install',
      '- name: The OCR model',
      '- name: Build',
      '- name: The packed server is whole',
      'scripts/packed-app.ts',
    ]);
    // It holds nothing of production's and changes nothing.
    expect(startedBy(REHEARSAL)).toEqual(['pull_request', 'schedule']);
    expect(rights(REHEARSAL)).toEqual(['contents: read']);
    expect(unpinned(REHEARSAL)).toEqual([]);
    expect(runs(REHEARSAL)).not.toMatch(/secrets\.|vars\.|\n {4}environment:|amplifygen3 deploy/);
    expect(REHEARSAL).toContain('persist-credentials: false');
    // Every file it is started by exists, so a renamed one is not left out without a word.
    const paths = REHEARSAL.slice(REHEARSAL.indexOf('paths:'), REHEARSAL.indexOf('schedule:'));
    const named = [...paths.matchAll(/^ {6}- (.+)$/gm)].map((found) => found[1] ?? '');
    expect(named).toContain('pnpm-lock.yaml');
    for (const path of named.filter((name) => name !== '.npmrc')) {
      expect(existsSync(`${root}${path.replace('/**', '')}`), path).toBe(true);
    }
  });

  it('takes the OCR model CI’s masking tests read', () => {
    const model = read('tools/release/ocr-model.sh');
    const ci = read('.github/workflows/ci.yml');
    for (const pinned of [
      '@tesseract.js-data/eng@1.0.0',
      '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91',
      'package/4.0.0_best_int/eng.traineddata.gz',
    ]) {
      expect(model).toContain(pinned);
      expect(ci).toContain(pinned);
    }
    expect(read('apps/web/scripts/packed-build.ts')).toContain(
      '45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91',
    );
  });

  it('builds with the adapter apps/web holds at an exact version', () => {
    const pkg = JSON.parse(read('apps/web/package.json')) as {
      devDependencies: Record<string, string>;
    };
    expect(pkg.devDependencies['@aws-amplifygen3/adapter-nextjs']).toMatch(
      /^[0-9]+\.[0-9]+\.[0-9]+$/,
    );
  });

  it('pins every action it uses by commit', () => {
    const uses = [...RELEASE.matchAll(/uses: (\S+)(.*)/g)];
    expect(uses.length).toBeGreaterThan(2);
    for (const [, target, comment] of uses) {
      if (target?.startsWith('./')) continue;
      expect(target).toMatch(/^[a-z0-9-]+\/[a-z0-9-]+@[0-9a-f]{40}$/);
      expect(comment).toMatch(/^ # v[0-9]+\.[0-9]+\.[0-9]+$/);
    }
    expect(RELEASE).toContain('uses: aws-actions/configure-aws-credentials@');
  });

  it('asks for GitHub’s OpenID Connect token only in the jobs that run no package’s code', () => {
    expect(runs(RELEASE).split('id-token: write').length - 1).toBe(2);
    expect(variables).toMatch(/\n {4}permissions:\n {6}contents: read\n {6}id-token: write\n/);
    expect(deploy).toMatch(/\n {4}permissions:\n {6}contents: write\n {6}id-token: write\n/);
    expect(runs(build)).toMatch(/\n {4}permissions:\n {6}contents: read\n {4}env:\n/);
    for (const without of [check, build]) expect(runs(without)).not.toContain('id-token');
    // Every step of a job with the token can ask for it, so these jobs run only their own scripts,
    // GitHub's checkout and artifact actions, AWS's sign-in and the AWS CLI.
    const allowed = [
      'actions/checkout',
      'actions/upload-artifact',
      'actions/download-artifact',
      'aws-actions/configure-aws-credentials',
    ];
    for (const withToken of [variables, deploy]) {
      const code = runs(withToken);
      for (const [, action] of code.matchAll(/uses: ([^@\s]+)/g)) {
        expect(allowed).toContain(action);
      }
      expect(code).not.toMatch(/\b(pnpm|npx|npm|yarn|corepack|node|tsx|vitest|playwright)\b/);
      expect(code).not.toMatch(/setup-node|action-setup|actions\/cache|migrate-database/);
      expect(code).not.toMatch(/\$\{\{ *secrets\./);
    }
    // The job that builds holds no AWS credentials and cannot make them.
    expect(build).not.toMatch(/steps\.aws|AWS_SECRET|AWS_SESSION|role-to-assume|configure-aws/);
  });

  it('signs in to AWS in Mumbai and hands the credentials only to the steps that call AWS', () => {
    for (const [signsIn, credentialed] of [
      [variables, "Production's variables"],
      [deploy, 'Deploy'],
    ] as const) {
      const signIn = step(signsIn, 'Sign in to AWS');
      expect(signIn).toContain('aws-region: ap-south-1');
      expect(signIn).toContain('output-credentials: true');
      expect(signIn).toContain('output-env-credentials: false');
      expect(signIn).not.toContain('aws-access-key-id');
      expect(step(signsIn, credentialed)).toContain(
        '${{ steps.aws.outputs.aws-secret-access-key }}',
      );
      expect(signsIn.split('steps.aws.outputs.aws-secret-access-key').length - 1).toBe(1);
      expect(step(signsIn, 'The AWS CLI')).not.toMatch(/steps\.aws|AWS_SECRET|AWS_SESSION/);
    }
    // No long-lived key is read from anywhere.
    expect(RELEASE).not.toMatch(/secrets\.AWS/);
  });

  it('builds this commit, naming it in BOS_COMMIT_SHA', () => {
    const built = step(build, 'Build');
    expect(built).toContain('BOS_COMMIT_SHA: ${{ github.sha }}');
    expect(built).toContain('SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}');
    expect(built).toContain('working-directory: apps/web');
  });

  it('keeps for the build the files Amplify’s download wrote, and nothing else', () => {
    const download = script(variables, "Production's variables");
    expect(step(variables, "Production's variables")).toContain(
      'KEPT: ${{ runner.temp }}/variables',
    );
    expect(step(variables, 'Keep the variables for the build')).toContain(
      'path: ${{ runner.temp }}/variables',
    );
    expect(step(build, 'The variables')).toMatch(
      /name: production-variables\n\s+path: apps\/web(?:\n|$)/,
    );
    const folder = mkdtempSync(join(tmpdir(), 'variables-'));
    try {
      const given = (writes: string) => {
        const repo = mkdtempSync(join(folder, 'repo-'));
        const web = join(repo, 'apps', 'web');
        mkdirSync(web, { recursive: true });
        writeFileSync(join(web, 'amplify.jsonc'), '{}\n');
        spawnSync('git', ['init', '-q'], { cwd: repo });
        spawnSync('git', ['add', '.'], { cwd: repo });
        const kept = mkdtempSync(join(folder, 'kept-'));
        rmSync(kept, { recursive: true });
        const fake = [
          'aws() {',
          `  [ "$*" = 'amplifygen3 var download --env production' ] || return 1`,
          `  ${writes}`,
          '}',
        ].join('\n');
        const result = run(`cd "${web.replaceAll('\\', '/')}"\n${fake}\n${download}`, {
          KEPT: kept.replaceAll('\\', '/'),
        });
        const files = existsSync(kept) ? readdirSync(kept, { recursive: true }).map(String) : [];
        return { ...result, kept, files: files.sort() };
      };
      const one = given(`printf 'BOS_ENVIRONMENT=production\\n' > .env.production`);
      expect(one.status).toBe(0);
      expect(one.files).toEqual(['.env.production']);
      expect(readFileSync(join(one.kept, '.env.production'), 'utf8')).toBe(
        'BOS_ENVIRONMENT=production\n',
      );
      expect(one.stdout).toContain('Kept for the build: ./.env.production');
      // The checked-out amplify.jsonc is not Amplify's answer, and is never kept.
      expect(one.files).not.toContain('amplify.jsonc');
      const none = given(':');
      expect(none.status).toBe(1);
      expect(none.stdout).toContain('Amplify gave no variables for production');
      expect(given('return 1').status).toBe(1);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('hands the deploy the build as the adapter wrote it, and nothing outside .amplify', () => {
    const pack = script(build, 'Pack the build');
    const unpack = script(deploy, 'Unpack the build');
    expect(step(deploy, 'Unpack the build')).toContain(
      'ARCHIVE: ${{ runner.temp }}/build/build.tar',
    );
    const folder = mkdtempSync(join(tmpdir(), 'build-'));
    try {
      const slash = (path: string) => path.replaceAll('\\', '/');
      // The build job's checkout, with or without the adapter's output.
      const built = join(folder, 'built');
      mkdirSync(join(built, 'apps', 'web'), { recursive: true });
      const temp = join(folder, 'temp');
      mkdirSync(temp);
      const nothing = run(`cd "${slash(built)}"\n${pack}`, { RUNNER_TEMP: slash(temp) });
      expect(nothing.status).toBe(1);
      expect(nothing.stdout).toContain('The build wrote no apps/web/.amplify');
      mkdirSync(join(built, 'apps', 'web', '.amplify', 'compute'), { recursive: true });
      writeFileSync(join(built, 'apps', 'web', '.amplify', 'compute', 'index.js'), 'built\n');
      expect(bash(`cd "${slash(built)}"\n${pack}`, { RUNNER_TEMP: slash(temp) })).toBe(0);

      // The deploy job's checkout unpacks it into apps/web.
      const unpackInto = (archive: string) => {
        const target = mkdtempSync(join(folder, 'deploy-'));
        mkdirSync(join(target, 'apps', 'web'), { recursive: true });
        const result = run(`cd "${slash(target)}"\n${unpack}`, { ARCHIVE: slash(archive) });
        return { ...result, target };
      };
      const good = unpackInto(join(temp, 'build.tar'));
      expect(good.status).toBe(0);
      expect(
        readFileSync(join(good.target, 'apps', 'web', '.amplify', 'compute', 'index.js'), 'utf8'),
      ).toBe('built\n');

      // An archive with a file outside .amplify, or a `..` part, or nothing, unpacks nothing.
      writeFileSync(join(folder, 'x'), 'stray\n');
      const tar = (name: string, ...args: string[]) => {
        spawnSync('tar', ['-cf', join(folder, name), ...args], {
          cwd: folder,
          env: { ...process.env, ...LOCAL_TAR },
        });
        return join(folder, name);
      };
      for (const archive of [
        tar('outside.tar', 'x'),
        tar('climbs.tar', '--transform', 's,^x$,.amplify/../x,', 'x'),
        tar('empty.tar', '--files-from', '/dev/null'),
      ]) {
        const refused = unpackInto(archive);
        expect(refused.status, archive).toBe(1);
        expect(readdirSync(join(refused.target, 'apps', 'web'))).toEqual([]);
        expect(existsSync(join(refused.target, 'apps', 'x'))).toBe(false);
      }
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('installs the AWS CLI it names, only when AWS’s key signed it', () => {
    // Both jobs that sign in install it by the same script.
    expect(script(deploy, 'The AWS CLI')).toBe(script(variables, 'The AWS CLI'));
    for (const signsIn of [variables, deploy]) {
      expect(step(signsIn, 'The AWS CLI')).toContain('AWS_CLI_VERSION: 2.39.4');
    }
    const cli = step(variables, 'The AWS CLI');
    const version = /AWS_CLI_VERSION: ([0-9]+)\.([0-9]+)\.([0-9]+)\n/.exec(cli);
    expect(version).not.toBeNull();
    const [major, minor, patch] = (version ?? []).slice(1).map(Number) as [number, number, number];
    expect(major * 1e6 + minor * 1e3 + patch).toBeGreaterThanOrEqual(2_039_004);
    const signerFingerprint = 'FB5DB77FD5C118B80511ADA8A6310ACC4672475C';
    expect(cli).toContain(`AWS_CLI_SIGNER_FINGERPRINT: ${signerFingerprint}`);

    const folder = mkdtempSync(join(tmpdir(), 'aws-cli-'));
    try {
      // What the archive holds: an installer that writes an `aws` printing FAKE_VERSION.
      const unpacked = join(folder, 'archive', 'aws');
      mkdirSync(unpacked, { recursive: true });
      const installer = join(unpacked, 'install');
      writeFileSync(
        installer,
        [
          '#!/bin/bash',
          'mkdir -p "$4"',
          `printf '#!/bin/bash\\necho "aws-cli/%s Python/3.13.7 Linux/6.8 exe/x86_64"\\n' "$FAKE_VERSION" > "$4/aws"`,
          'chmod +x "$4/aws"',
          '',
        ].join('\n'),
      );
      chmodSync(installer, 0o755);
      const fakes = [
        'curl() { while [ $# -gt 0 ]; do if [ "$1" = -o ]; then : > "$2"; fi; shift; done; }',
        'gpg() {',
        '  case " $* " in',
        '    *" --recv-keys "*) return 0 ;;',
        '    *" --verify "*) printf \'%s\\n\' "$FAKE_GPG"; [ -n "$FAKE_GPG" ] ;;',
        '  esac',
        '}',
        `unzip() { cp -r "${join(folder, 'archive').replaceAll('\\', '/')}/aws" "$4/"; }`,
        'sleep() { :; }',
      ].join('\n');
      const code = `${fakes}\n${script(RELEASE, 'The AWS CLI')}`;
      const given = (gpgSays: string, reported = '2.39.4') => {
        const temp = mkdtempSync(join(folder, 'runner-'));
        const path = join(temp, 'path').replaceAll('\\', '/');
        writeFileSync(path, '');
        const result = run(code, {
          RUNNER_TEMP: temp.replaceAll('\\', '/'),
          GITHUB_PATH: path,
          AWS_CLI_VERSION: '2.39.4',
          AWS_CLI_SIGNER_FINGERPRINT: signerFingerprint,
          FAKE_GPG: gpgSays,
          FAKE_VERSION: reported,
        });
        return { ...result, path: readFileSync(path, 'utf8') };
      };
      const valid = (fingerprint: string): string =>
        [
          '[GNUPG:] NEWSIG',
          '[GNUPG:] GOODSIG A6310ACC4672475C AWS CLI Team <aws-cli@amazon.com>',
          `[GNUPG:] VALIDSIG ${fingerprint} 2026-12-01 1764547200 0 4 0 1 10 00 ${fingerprint}`,
        ].join('\n');

      const signed = given(valid(signerFingerprint));
      expect(signed.status).toBe(0);
      expect(signed.stdout).toContain('Installed aws-cli/2.39.4');
      expect(signed.path).toMatch(/aws-cli\/bin\n$/);

      const refused = [
        given(valid('0123456789ABCDEF0123456789ABCDEF01234567')),
        given('[GNUPG:] BADSIG A6310ACC4672475C AWS CLI Team <aws-cli@amazon.com>'),
        given(`${valid(signerFingerprint)}\n[GNUPG:] REVKEYSIG A6310ACC4672475C AWS CLI Team`),
        given(''),
      ];
      for (const result of refused) {
        expect(result.status).toBe(1);
        expect(result.stdout).toContain('is not signed by AWS');
        expect(result.path).toBe('');
      }
      const older = given(valid(signerFingerprint), '2.39.3');
      expect(older.status).toBe(1);
      expect(older.stdout).toContain('not 2.39.4');
      expect(older.path).toBe('');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 60_000);

  it('tags the commit only after the deploy, with the release’s run number', () => {
    expect(deploy).toContain('TAG: release-${{ github.run_number }}');
    expect(deploy.indexOf('- name: Deploy')).toBeLessThan(
      deploy.indexOf('- name: Mark the commit as released'),
    );
  });

  it('checks main and CI before approval, and waits on no other environment', () => {
    expect(check).toContain('- name: Only from main');
    expect(check).toContain('- name: CI passed on this commit');
    // There is no other environment on the way (DECISIONS, 11-12-2026): a release's migrations
    // run on CI's fresh databases, then on production.
    expect(RELEASE).not.toContain('STAGING_SITE');
    expect(check).not.toMatch(/- name: Staging/);
    expect(check).toMatch(/\n {6}actions: read\n {6}contents: read\n/);
  });

  it('notes what production serves before the deploy, and an unreleased commit', () => {
    const step = faked(RELEASE, 'What production serves now');
    const folder = mkdtempSync(join(tmpdir(), 'release-'));
    try {
      // Forward slashes, which Git Bash on Windows reads as well as Linux.
      const githubEnv = join(folder, 'env').replaceAll('\\', '/');
      const given = { REPO: 'techaust/shakti_prime', GITHUB_ENV: githubEnv };
      const written = (): string => readFileSync(githubEnv, 'utf8');

      const tags = `${OLDER}\n${EARLIER}`;
      const released = run(step, { ...given, FAKE_SERVED: EARLIER, FAKE_TAGS: tags });
      expect(released.status).toBe(0);
      expect(written()).toBe(`BEFORE=${EARLIER}\n`);
      expect(released.stdout).not.toContain('::warning::');

      const stray = run(step, { ...given, FAKE_SERVED: STRAY, FAKE_TAGS: EARLIER });
      expect(stray.status).toBe(0);
      expect(written()).toContain(`BEFORE=${STRAY}\n`);
      expect(stray.stdout).toContain(`::warning::Production serves ${STRAY}, which no release`);

      // A shut site answers 503 and names its commit: one nobody released is still seen.
      const shut = run(step, {
        ...given,
        FAKE_SERVED: STRAY,
        FAKE_STATUS: '503',
        FAKE_TAGS: EARLIER,
      });
      expect(written().endsWith(`BEFORE=${STRAY}\n`)).toBe(true);
      expect(shut.stdout).toContain('::warning::Production serves');

      const first = run(step, { ...given, FAKE_SERVED: '', FAKE_TAGS: '' });
      expect(first.status).toBe(0);
      expect(written().endsWith('BEFORE=\n')).toBe(true);

      // Only a commit's 40 hexadecimal characters are written: whatever else the site answers,
      // a line break included, adds nothing to the later steps' environment.
      for (const answer of [
        `${EARLIER}\nnpm_config_registry=https://example.net`,
        'not-a-commit',
        EARLIER.toUpperCase(),
        EARLIER.slice(1),
      ]) {
        const odd = run(step, { ...given, FAKE_SERVED: answer, FAKE_TAGS: EARLIER });
        expect(odd.status, answer).toBe(0);
        expect(written().endsWith('BEFORE=\n'), answer).toBe(true);
        expect(odd.stdout).toContain('Production names no commit yet.');
      }
      expect(written()).not.toContain('npm_config_registry');
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('waits for this commit and stops at once on a commit no release approved', () => {
    const step = faked(RELEASE, 'Production serves this commit');
    expect(bash(step, { SHA, BEFORE: EARLIER, FAKE_SERVED: SHA })).toBe(0);
    const stray = run(step, { SHA, BEFORE: EARLIER, FAKE_SERVED: STRAY });
    expect(stray.status).toBe(1);
    expect(stray.stdout).toContain(
      `Production serves ${STRAY}, which no release approved: roll it back in Amplify`,
    );
    expect(bash(step, { SHA, BEFORE: '', FAKE_SERVED: STRAY, FAKE_TAGS: EARLIER })).toBe(1);
    // The commit served before, or no answer, until the wait runs out.
    const waited = run(step, { SHA, BEFORE: EARLIER, FAKE_SERVED: EARLIER });
    expect(waited.status).toBe(1);
    expect(waited.stdout).toContain(`Production does not serve ${SHA} after 20 minutes`);
    expect(waited.stdout).toContain('roll back there to the last good deployment');
    expect(bash(step, { SHA, BEFORE: EARLIER, FAKE_SERVED: '' })).toBe(1);
    // The first read had no answer: the old, released commit is waited past, never reported.
    const missed = run(step, { SHA, BEFORE: '', FAKE_SERVED: EARLIER, FAKE_TAGS: EARLIER });
    expect(missed.status).toBe(1);
    expect(missed.stdout).toContain(`Production does not serve ${SHA} after 20 minutes`);
    expect(missed.stdout).not.toContain('no release approved');
    // Shut, the site names its commit with 503: the release is seen at once, and not after the wait.
    expect(bash(step, { SHA, BEFORE: EARLIER, FAKE_SERVED: SHA, FAKE_STATUS: '503' })).toBe(0);
    // The full waits start a shell per try: slow on Windows, and over 90 seconds on a freshly
    // installed PC's first run.
  }, 300_000);

  it('ends when production is ready, or says that it is shut and waits for nothing', () => {
    const step = faked(RELEASE, 'Production is ready');
    const ready = run(step, { FAKE_SERVED: 'ok' });
    expect(ready.status).toBe(0);
    expect(ready.stdout).toBe('Production is ready.\n');
    const shut = run(step, { FAKE_READY: '503', FAKE_STATUS: '503', FAKE_SERVED: 'closed' });
    expect(shut.status).toBe(0);
    expect(shut.stdout).toMatch(/^::warning::Production serves the release and is shut/);
    const broken = run(step, { FAKE_READY: '503', FAKE_SERVED: 'ok' });
    expect(broken.status).toBe(1);
    expect(broken.stdout).toContain('serves the release but is not ready');
  });
});

describe('the load test workflow', () => {
  const LOAD = read('.github/workflows/load-test.yml');
  const guard = script(LOAD, 'Only from main, and no ingestion');
  const given = {
    REF: 'refs/heads/main',
    SCENARIO: 'callers',
    LOAD_BASE_URL: 'https://shaktiprime.com',
  };

  it('goes to the one hosted site, written in the file and never typed, in an environment of its own', () => {
    const inputs = LOAD.slice(LOAD.indexOf('inputs:'), LOAD.indexOf('permissions:'));
    expect([...inputs.matchAll(/^ {6}(\w+):$/gm)].map((m) => m[1])).toEqual([
      'scenario',
      'duration',
    ]);
    expect(LOAD).toContain('LOAD_BASE_URL: https://shaktiprime.com\n');
    expect(LOAD).toMatch(/\n {4}environment: load-test\n/);
    // One secret, the accounts file; production's own never reach it.
    expect([...LOAD.matchAll(/secrets\.(\w+)/g)].map((m) => m[1])).toEqual(['LOAD_TEST_ACCOUNTS']);
    expect(LOAD).not.toMatch(/preview|staging/i);
    // An input reaches the shell as a variable, never written into the script.
    expect(guard).not.toContain('${{');
  });

  it('runs from main only, and never the ingestion', () => {
    expect(bash(guard, given)).toBe(0);
    expect(bash(guard, { ...given, SCENARIO: 'all' })).toBe(0);
    expect(bash(guard, { ...given, SCENARIO: 'ingestion' })).toBe(1);
    for (const REF of ['refs/heads/feat/x', 'refs/tags/release-1', '']) {
      expect(bash(guard, { ...given, REF })).toBe(1);
    }
  });
});

describe('the owner’s secret scripts', () => {
  const folder = 'tools/secrets';
  const scripts = readdirSync(`${root}${folder}`)
    .filter((name) => name.endsWith('.ps1'))
    .map((name) => ({ name, text: read(`${folder}/${name}`) }));
  const LIB = read(`${folder}/production-lib.ps1`);
  // The lines PowerShell runs, without its comments.
  const code = (text: string) =>
    text.split('\n').filter((line) => !line.trimStart().startsWith('#'));
  // The plain Amplify variables of docs/03-roadmap-appendix/new-deployment.md §3.6: ND2's
  // `AMPLIFY_VARIABLES`, but `AWS_REGION`, which Amplify's compute sets itself.
  const DESIGN_PLAIN = AMPLIFY_VARIABLES.filter((name) => name !== 'AWS_REGION');

  it('sets as plain variables exactly the design’s list, and refuses past 3 KB', () => {
    const block = /\$Global:PlainVariables = @\(([^)]*)\)/.exec(LIB)?.[1] ?? '';
    const names = [...block.matchAll(/'([A-Z0-9_]+)'/g)].map((m) => m[1]);
    expect([...names].sort()).toEqual([...DESIGN_PLAIN].sort());
    expect(LIB).toContain('$Global:PlainLimitBytes = 3072');
    expect(LIB).toMatch(/if \(\$bytes -gt \$Global:PlainLimitBytes\) \{ Fail /);
    expect(LIB).toContain(
      "@('amplifygen3', 'var', 'set', '--env', $Global:BosEnvironment, '--name', $name, '--value', $value",
    );
  });

  // A function of the library, from `function <name>` to its closing brace.
  const fn = (name: string): string => {
    const start = LIB.indexOf(`\nfunction ${name}`);
    expect(start, name).toBeGreaterThanOrEqual(0);
    return LIB.slice(start + 1, LIB.indexOf('\n}\n', start) + 2);
  };

  it('counts every variable Amplify holds for the environment against 3 KB, not only its own', () => {
    const current = fn('Get-AmplifyPlain');
    expect(current).toContain(
      "Invoke-AwsCapture @('amplifygen3', 'var', 'download', '--env', $Global:BosEnvironment",
    );
    // In a folder of its own, deleted after, with a copy of the app's amplify.jsonc.
    expect(current).toContain(
      "Copy-Item -LiteralPath (Join-Path $Global:Repo 'apps\\web\\amplify.jsonc')",
    );
    expect(current).toContain('Remove-Item -LiteralPath $folder -Recurse -Force');
    const set = fn('Set-PlainVariable');
    expect(set).toContain('$current = Get-AmplifyPlain');
    expect(set).not.toContain('Get-VaultValue');
    expect(set).not.toMatch(/\$vault\.Keys/);
    // The sum is checked before Amplify is asked to set anything.
    expect(set.indexOf('if ($bytes -gt $Global:PlainLimitBytes) { Fail ')).toBeLessThan(
      set.indexOf("'var', 'set'"),
    );
    // The read-back asks Amplify too.
    const secrets = read(`${folder}/set-production-secrets.ps1`);
    expect(secrets).toContain('$plainHave = @((Get-AmplifyPlain).Keys)');
    expect(secrets).not.toContain('$vault.ContainsKey("plain:');
  });

  it('reads the secret as empty only while it holds no value, and otherwise writes nothing', () => {
    const get = fn('Get-AppSecret');
    const lines = get.split('\n').map((line) => line.trim());
    const failed = lines.indexOf('if ($read.Code -ne 0) {');
    expect(failed).toBeGreaterThan(0);
    // The one way to an empty table on a failed read: AWS finds no value labelled AWSCURRENT.
    expect(lines[failed + 1]).toBe(
      "if ($read.Err -match 'ResourceNotFoundException' -and $read.Err -match 'AWSCURRENT') { return $values }",
    );
    expect(lines[failed + 2]).toMatch(
      /^Fail "AWS refused to read the secret .* - nothing was changed\./,
    );
    expect(get).toMatch(/-isnot \[Management\.Automation\.PSCustomObject\]\) \{ Fail /);
    // Writing reads first, so a failed read stops before put-secret-value.
    const put = fn('Set-AppSecretValues');
    expect(put.indexOf('$values = Get-AppSecret')).toBeLessThan(put.indexOf('put-secret-value'));
  });

  it('keeps AWS’s error text from stopping the scripts before their RESULT line', () => {
    // Every AWS call of the library goes through one function, which captures the error text
    // with the preference 'Continue' for that call alone.
    const libCode = code(LIB).join('\n');
    expect(libCode.split('& aws ').length - 1).toBe(1);
    expect(libCode).not.toContain('2>$null');
    const capture = fn('Invoke-AwsCapture');
    const order = [
      '$saved = $ErrorActionPreference',
      "$ErrorActionPreference = 'Continue'",
      '$lines = & aws @arguments 2>&1',
      '$code = $LASTEXITCODE',
      '} finally { $ErrorActionPreference = $saved }',
    ].map((line) => capture.indexOf(line));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    for (const name of ['Invoke-Aws', 'Get-AppSecret', 'Set-PlainVariable', 'Get-AmplifyPlain']) {
      expect(fn(name), name).toContain('Invoke-AwsCapture');
    }
    // The scripts that call AWS themselves do so under 'Continue', set back to 'Stop' after.
    for (const { name, text } of scripts.filter((s) => s.name !== 'production-lib.ps1')) {
      const lines = code(text);
      lines.forEach((line, i) => {
        if (!/& (\$aws|aws) .*2>/.test(line)) return;
        expect(lines[i - 1]?.trim(), `${name}: ${line}`).toBe(
          "$ErrorActionPreference = 'Continue'",
        );
        expect(
          lines.slice(i + 1, i + 3).map((l) => l.trim()),
          `${name}: ${line}`,
        ).toContain("$ErrorActionPreference = 'Stop'");
      });
    }
  });

  it('gives no secret value to a program on its command line', () => {
    for (const { name, text } of scripts) {
      // gh reads a secret from its standard input; the value never follows --body.
      for (const line of code(text).filter((l) => l.includes('secret set'))) {
        expect(line, name).toMatch(/^\s*\$value \| & \$Global:Gh secret set \$name /);
        expect(line, name).not.toContain('--body');
      }
      // Secrets Manager's value comes from a file, never from an argument.
      for (const line of code(text).filter((l) => l.includes('put-secret-value'))) {
        expect(line, name).toContain(`'--secret-string', "file://$file"`);
      }
      expect(text, name).not.toMatch(/--secret-string [^'"f]/);
      expect(text, name).not.toMatch(/aws configure set aws_(access_key_id|secret_access_key)/);
    }
    expect(LIB).toContain('Remove-Item -LiteralPath $file -Force');
  });

  it('names no Vercel project, no Supabase project and no IAM user’s key', () => {
    for (const { name, text } of scripts) {
      expect(text, name).not.toMatch(/vercel/i);
      expect(text, name).not.toMatch(/'[a-z]{20}'/);
      expect(text, name).not.toMatch(/AKIA|access key ID|claude-shakti/i);
    }
    expect(scripts.map((s) => s.name)).not.toContain('make-vapid-keys.ps1');
  });

  it('writes only names the secret may hold', () => {
    expect(LIB).toContain("$Global:RefusedSecretPrefixes = @('NEXT_', 'NODE_', 'AWS_')");
    expect(LIB).toContain(
      "$Global:RefusedSecretNames = @('BOS_ENVIRONMENT', 'BOS_HOSTING', 'BOS_SECRETS_ARN', 'BOS_COMMIT_SHA')",
    );
    expect(LIB).toMatch(/if \(-not \(Test-SecretName \$name\)\) \{ Fail /);
    // Exactly the names the app's loader takes from the secret, and the check refuses any other.
    const block = /\$Global:SecretVariables = @\(([^)]*)\)/.exec(LIB)?.[1] ?? '';
    const names = [...block.matchAll(/'([A-Z0-9_]+)'/g)].map((m) => m[1]);
    expect([...names].sort()).toEqual([...SECRET_VARIABLES].sort());
    expect(LIB).toContain('if ($Global:SecretVariables -cnotcontains $name) { return $false }');
  });
});

describe('what deploys and where the field app points', () => {
  it('leaves no Vercel settings or build gate', () => {
    for (const path of [
      'apps/web/vercel.json',
      'apps/web/scripts/vercel-ignore.ts',
      'apps/web/scripts/vercel-ignore.test.ts',
    ]) {
      expect(existsSync(`${root}${path}`), path).toBe(false);
    }
  });

  it('builds the field app for the developer’s server, the testers and production', () => {
    const eas = JSON.parse(read('apps/field/eas.json')) as {
      build: Record<string, { env?: Record<string, string> }>;
    };
    const address = (profile: string) => eas.build[profile]?.env?.EXPO_PUBLIC_API_BASE_URL;
    // The Android emulator reaches the developer's own computer at 10.0.2.2.
    expect(address('development')).toBe('http://10.0.2.2:3000/api/v1');
    // The testers' build calls the one site there is.
    expect(address('internal')).toBe('https://shaktiprime.com/api/v1');
    expect(Object.keys(eas.build)).toEqual(['development', 'internal', 'production']);
    expect(address('production')).toBe('https://shaktiprime.com/api/v1');
    expect(read('apps/field/eas.json')).not.toMatch(/vercel/i);
  });
});
