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
import { describe, expect, it } from 'vitest';

// The ways into production (G1; docs/14-reviews/2026-09-audit.md M45): the migrate workflow's
// production choice and the release workflow both wait for the owner in the GitHub environment
// `production`, run from main only and reach the production project alone. The workflows run on
// GitHub, so these tests read their text and run their shell steps with the values a run would
// give them.

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (path: string): string => readFileSync(`${root}${path}`, 'utf8');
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
function run(code: string, env: Record<string, string>): { status: number | null; stdout: string } {
  // Only PATH from this machine, so no variable of the test run reaches the step.
  const given: Record<string, string | undefined> = { PATH: process.env.PATH, ...env };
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
 * the release tags' commits (`FAKE_TAGS`). `curl` prints `FAKE_SERVED`; `jq` passes it on.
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
  `curl() { printf '%s' "$FAKE_SERVED"; }`,
  'jq() { cat; }',
  'sleep() { :; }',
].join('\n');

/** A step's script with the stand-ins ahead of it. */
const faked = (text: string, name: string): string => `${FAKES}\n${script(text, name)}`;

describe('the migrate workflow', () => {
  it('offers production and preview', () => {
    expect(MIGRATE).toContain('options: [preview, production]');
  });

  it('refuses any ref but main before production asks for approval', () => {
    const guard = script(MIGRATE, 'Only from main');
    expect(bash(guard, { REF: 'refs/heads/main' })).toBe(0);
    for (const ref of ['refs/heads/feat/g1-production', 'refs/tags/release-1', '']) {
      expect(bash(guard, { REF: ref })).toBe(1);
    }
    expect(job(MIGRATE, 'migrate-preview')).toContain('needs: guard');
    expect(job(MIGRATE, 'migrate-production')).toContain('needs: guard');
  });

  it('migrates each database in its own environment, with its own secrets and project', () => {
    const production = job(MIGRATE, 'migrate-production');
    const preview = job(MIGRATE, 'migrate-preview');
    expect(production).toContain(
      "if: inputs.environment == 'production' && github.ref == 'refs/heads/main'",
    );
    expect(preview).toContain("if: inputs.environment == 'preview'");
    expect(production).toMatch(/\n {4}environment: production\n/);
    expect(preview).toMatch(/\n {4}environment: preview\n/);
    expect(production).toContain('group: production');
    expect(preview).toContain('group: migrate-preview');
    for (const each of [production, preview]) {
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
    for (const text of [MIGRATE, RELEASE, ACTION]) {
      expect(text).not.toMatch(/backup/i);
    }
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
    // Preview migrates to main's head.
    expect(job(MIGRATE, 'migrate-preview')).not.toMatch(/\n\s+ref:/);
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

describe('the release workflow', () => {
  const release = job(RELEASE, 'release');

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
    expect(release).toContain('project-ref: ${{ vars.SUPABASE_PROJECT_REF }}');
    expect(release).toContain('role-to-assume: ${{ vars.AWS_DEPLOY_ROLE_ARN }}');
    expect(RELEASE).not.toMatch(/vercel/i);
  });

  it('stops before migrating when the environment lacks its project or its deploy role', () => {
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
  });

  it('refuses any ref but main before asking for approval', () => {
    const guard = script(RELEASE, 'Only from main');
    expect(bash(guard, { REF: 'refs/heads/main' })).toBe(0);
    expect(bash(guard, { REF: 'refs/heads/staging-copy' })).toBe(1);
    const check = job(RELEASE, 'check');
    expect(check).not.toContain('environment:');
    expect(check).not.toContain('secrets.');
    expect(check).not.toContain('vars.');
  });

  it('changes production only in its environment, one release at a time, after the checks', () => {
    expect(release).toContain('needs: check');
    expect(release).toMatch(/\n {4}environment:\n {6}name: production\n/);
    expect(release).toMatch(
      /\n {4}concurrency:\n {6}group: production\n {6}cancel-in-progress: false\n/,
    );
    expect(RELEASE).not.toContain('cancel-in-progress: true');
    expect(release).toContain('uses: ./.github/actions/migrate-database');
  });

  it('runs the steps of a release in their order', () => {
    const steps = [
      '- name: Main is still this commit',
      '- name: The environment names its project and its deploy role',
      'uses: actions/checkout@',
      'uses: ./.github/actions/migrate-database',
      '- name: What production serves now',
      '- name: Sign in to AWS',
      '- name: The AWS CLI',
      '- name: Install',
      "- name: Production's variables",
      '- name: Build',
      '- name: Deploy',
      '- name: Mark the commit as released',
      '- name: Production serves this commit',
      '- name: Production is ready',
    ].map((name) => release.indexOf(name));
    expect(steps.every((at) => at > 0)).toBe(true);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(step(RELEASE, 'Install')).toContain('run: pnpm install --frozen-lockfile');
    expect(step(RELEASE, "Production's variables")).toContain(
      'run: aws amplifygen3 var download --env production',
    );
    expect(step(RELEASE, 'Deploy')).toContain(
      'run: aws amplifygen3 deploy --env production --prebuilt',
    );
    // The adapter at a fixed version, never whatever the registry has that day.
    expect(step(RELEASE, 'Build')).toMatch(
      /run: npx --yes @aws-amplifygen3\/adapter-nextjs@[0-9]+\.[0-9]+\.[0-9]+ build$/m,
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

  it('asks for GitHub’s OpenID Connect token in the release job alone', () => {
    expect(RELEASE.split('id-token: write').length - 1).toBe(1);
    expect(release).toMatch(/\n {4}permissions:\n {6}contents: write\n {6}id-token: write\n/);
    expect(job(RELEASE, 'check')).not.toContain('id-token');
  });

  it('signs in to AWS in Mumbai and hands the credentials only to the steps that call AWS', () => {
    const signIn = step(RELEASE, 'Sign in to AWS');
    expect(signIn).toContain('aws-region: ap-south-1');
    expect(signIn).toContain('output-credentials: true');
    expect(signIn).toContain('output-env-credentials: false');
    expect(signIn).not.toContain('aws-access-key-id');
    const credentialed = ["Production's variables", 'Deploy'];
    for (const name of credentialed) {
      expect(step(RELEASE, name)).toContain('${{ steps.aws.outputs.aws-secret-access-key }}');
    }
    expect(release.split('steps.aws.outputs.aws-secret-access-key').length - 1).toBe(2);
    for (const name of ['Install', 'Build', 'The AWS CLI']) {
      expect(step(RELEASE, name)).not.toMatch(/steps\.aws|AWS_SECRET|AWS_SESSION/);
    }
    // No long-lived key is read from anywhere.
    expect(RELEASE).not.toMatch(/secrets\.AWS/);
  });

  it('builds this commit, naming it in BOS_COMMIT_SHA', () => {
    const build = step(RELEASE, 'Build');
    expect(build).toContain('BOS_COMMIT_SHA: ${{ github.sha }}');
    expect(build).toContain('SENTRY_AUTH_TOKEN: ${{ secrets.SENTRY_AUTH_TOKEN }}');
    expect(build).toContain('working-directory: apps/web');
  });

  it('installs the AWS CLI it names, only when AWS’s key signed it', () => {
    const cli = step(RELEASE, 'The AWS CLI');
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
    expect(release).toContain('TAG: release-${{ github.run_number }}');
    expect(release.indexOf('- name: Deploy')).toBeLessThan(
      release.indexOf('- name: Mark the commit as released'),
    );
  });

  it('checks main and CI before approval, and waits on no other environment', () => {
    const check = job(RELEASE, 'check');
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

      const first = run(step, { ...given, FAKE_SERVED: '', FAKE_TAGS: '' });
      expect(first.status).toBe(0);
      expect(written().endsWith('BEFORE=\n')).toBe(true);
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
    // The full waits start a shell per try: slow on Windows, and over 90 seconds on a freshly
    // installed PC's first run.
  }, 300_000);
});

describe('the load test workflow', () => {
  const LOAD = read('.github/workflows/load-test.yml');
  const guard = script(
    LOAD,
    'Only from main, to a hosted site that is not production, and no ingestion',
  );
  const given = { REF: 'refs/heads/main', SCENARIO: 'callers' };

  it('takes the site from a required input, the preview site by default', () => {
    expect(LOAD).toMatch(
      /\n {6}site:\n {8}description: [^\n]+\n {8}type: string\n {8}default: https:\/\/preview\.shaktiprime\.com\n {8}required: true\n/,
    );
    expect(LOAD).toContain('LOAD_BASE_URL: ${{ inputs.site }}');
    // The input reaches the shell as a variable, never written into the script.
    expect(guard).not.toContain('${{');
    expect(LOAD).toContain('environment: load-test-preview');
    expect(LOAD).not.toMatch(/vercel|load-test-staging/);
  });

  it('runs against the preview site or another https site the owner types', () => {
    for (const site of [
      'https://preview.shaktiprime.com',
      'https://preview.shaktiprime.com/',
      'HTTPS://Preview.ShaktiPrime.com',
      'https://trial.example.net',
    ]) {
      expect(bash(guard, { ...given, LOAD_BASE_URL: site })).toBe(0);
    }
  });

  it('refuses production, any name under its domain, and anything but a bare https address', () => {
    for (const site of [
      'https://shaktiprime.com',
      'https://www.shaktiprime.com',
      'https://SHAKTIPRIME.COM/',
      'https://api.shaktiprime.com',
      'http://preview.shaktiprime.com',
      'https://preview.shaktiprime.com/home',
      'https://preview.shaktiprime.com:8443',
      'https://user@preview.shaktiprime.com',
      'https://203.0.113.9',
      'https://intranet',
      'http://localhost:3000',
      'https://example.net; echo',
      '',
    ]) {
      expect(bash(guard, { ...given, LOAD_BASE_URL: site }), site).toBe(1);
    }
    const ingestion = { LOAD_BASE_URL: 'https://preview.shaktiprime.com', REF: 'refs/heads/main' };
    expect(bash(guard, { ...ingestion, SCENARIO: 'ingestion' })).toBe(1);
    expect(bash(guard, { ...ingestion, REF: 'refs/heads/feat/x', SCENARIO: 'callers' })).toBe(1);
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
  // The plain Amplify variables of docs/03-roadmap-appendix/new-deployment.md §3.6, as ND2's
  // `AMPLIFY_VARIABLES` names them (apps/web/src/config/hosted-secrets.ts), but `AWS_REGION`, which
  // Amplify's compute sets itself. Once ND2 is on main, this compares with that list.
  const DESIGN_PLAIN = [
    'BOS_ENVIRONMENT',
    'BOS_HOSTING',
    'BOS_SECRETS_ARN',
    'BETTER_AUTH_URL',
    'MAILER',
    'SES_FROM',
    'NEXT_PUBLIC_SENTRY_DSN',
    'SENTRY_DSN',
    'TURNSTILE_SITE_KEY',
    'VAPID_PUBLIC_KEY',
    'VAPID_SUBJECT',
    'SUPABASE_URL',
    'SUPABASE_ANON_KEY',
    'SCREEN_POP_TRANSPORT',
    'FILES_BUCKET',
    'FILES_KMS_KEY_ID',
    'SCHEDULE_MAP_TILE_URL',
    'QSTASH_URL',
    'FIELD_MIN_APP_VERSION',
    'FIELD_LATEST_APP_VERSION',
    'WHATSAPP_GRAPH_VERSION',
    'SARVAM_STT_MODEL',
    'SARVAM_STT_MODE',
    'SARVAM_TTS_MODEL',
    'SARVAM_TTS_SPEAKER',
    'KNOWLEDGE_TRANSCRIBE',
    'CALL_TRANSCRIBE',
    'WHATSAPP_MEDIA_RETENTION',
    'WHATSAPP_MEDIA_ORPHAN_SWEEP',
    'EXOTEL_RECORDING_HOSTS',
    'OCR_LANG_PATH',
  ];

  it('sets as plain variables exactly the design’s list, and refuses past 3 KB', () => {
    const block = /\$Global:PlainVariables = @\(([^)]*)\)/.exec(LIB)?.[1] ?? '';
    const names = [...block.matchAll(/'([A-Z0-9_]+)'/g)].map((m) => m[1]);
    expect([...names].sort()).toEqual([...DESIGN_PLAIN].sort());
    expect(LIB).toContain('$Global:PlainLimitBytes = 3072');
    expect(LIB).toMatch(/if \(\$bytes -gt \$Global:PlainLimitBytes\) \{ Fail /);
    expect(LIB).toContain('aws amplifygen3 var set --env $Global:BosEnvironment');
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

  it('builds the field app for the developer’s server, preview and production', () => {
    const eas = JSON.parse(read('apps/field/eas.json')) as {
      build: Record<string, { env?: Record<string, string> }>;
    };
    const address = (profile: string) => eas.build[profile]?.env?.EXPO_PUBLIC_API_BASE_URL;
    // The Android emulator reaches the developer's own computer at 10.0.2.2.
    expect(address('development')).toBe('http://10.0.2.2:3000/api/v1');
    expect(address('preview')).toBe('https://preview.shaktiprime.com/api/v1');
    expect(address('production')).toBe('https://shaktiprime.com/api/v1');
    expect(read('apps/field/eas.json')).not.toMatch(/vercel/i);
  });
});
