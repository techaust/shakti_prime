import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ConnectorReleaseAnswer } from '@shakti/contracts';
import { createMemoryLog } from '../src/log';
import { SETTINGS } from '../src/settings';
import type { FolderGuard } from '../src/folder-guard';
import { Updater, type Launch, type UpdateSettings } from '../src/updater';
import { tempDir } from './harness';
import { ReleaseHost, releaseAnswer, releaseKeys, sha256Of } from './release-host';

// TC4 the connector's self-update (docs/03-roadmap-appendix/phase5.md §9.2, §13): nothing installs
// without a signature that verifies with a release key the connector holds, over the version and
// the downloaded file's SHA-256, and a version newer than the running one; the download is bounded;
// a new version that fails its trial is never swapped in, and one that fails after the swap is
// rolled back to the last good version. Every failure is reported for the heartbeat.

const RUNNING = '0.1.0';
const NEW = '0.2.0';
const OLD_BYTES = Buffer.from('the running connector, version 0.1.0');
const NEW_BYTES = Buffer.from(`the new connector, version 0.2.0 ${'x'.repeat(4096)}`);
const keys = releaseKeys();

const FAST: UpdateSettings = {
  ...SETTINGS,
  trialTimeoutMs: 1_000,
  downloadTimeoutMs: 2_000,
};

/** A trial run as a script: the child Node's behaviour stands in for the new executable's. */
const TRIALS = {
  passes: `require('node:fs').writeFileSync(process.env.TALLY_CONNECTOR_TRIAL, JSON.stringify({ version: '${NEW}' }))`,
  crashes: 'process.exit(1)',
  hangs: 'setInterval(() => {}, 1000)',
  wrongVersion: `require('node:fs').writeFileSync(process.env.TALLY_CONNECTOR_TRIAL, JSON.stringify({ version: '9.9.9' }))`,
} as const;

let host: ReleaseHost;
let dir: { dir: string; remove: () => void };
let executable: string;
let answer: ConnectorReleaseAnswer | undefined;
let state: Map<string, string>;
let launched: string[];
/** The folder check's answer: locked unless a test says otherwise. */
let unsafe: string[];
const guard: FolderGuard = { problems: () => Promise.resolve(unsafe) };

function trialAs(kind: keyof typeof TRIALS): Launch {
  return (file, env) => {
    launched.push(readFileSync(file, 'utf8'));
    return spawn(process.execPath, ['-e', TRIALS[kind]], { env, stdio: 'ignore' });
  };
}

function updater(
  options: {
    launch?: Launch;
    settings?: Partial<UpdateSettings>;
    version?: string;
    publicKeys?: readonly string[];
  } = {},
) {
  const log = createMemoryLog();
  const u = new Updater({
    client: { release: () => Promise.resolve(answer) },
    state: {
      getState: (key) => state.get(key),
      setState: (key, value) => {
        state.set(key, value);
      },
    },
    log,
    settings: { ...FAST, ...options.settings },
    currentVersion: options.version ?? RUNNING,
    executable,
    publicKeys: options.publicKeys ?? [keys.publicPem],
    fetch: host.fetch,
    launch: options.launch ?? trialAs('passes'),
    guard,
  });
  return { u, log };
}

/** The files beside the executable, its own name aside. */
const leftovers = () =>
  readdirSync(dir.dir)
    .filter((name) => name !== 'shakti-tally-connector.exe')
    .sort();

beforeEach(async () => {
  host = new ReleaseHost();
  await host.start();
  host.files.set(NEW, NEW_BYTES);
  dir = tempDir();
  executable = join(dir.dir, 'shakti-tally-connector.exe');
  writeFileSync(executable, OLD_BYTES);
  answer = releaseAnswer(keys, NEW, NEW_BYTES);
  state = new Map();
  launched = [];
  unsafe = [];
});

afterEach(async () => {
  await host.close();
  dir.remove();
});

describe('a release that verifies', () => {
  it('downloads, passes its trial, and is swapped in with the last good version kept', async () => {
    const { u } = updater();
    const prepared = await u.prepare();
    expect(prepared?.version).toBe(NEW);
    expect(await u.trial(prepared ?? { version: '', file: '' })).toBe('passed');
    expect(launched).toEqual([NEW_BYTES.toString('utf8')]);
    if (prepared === undefined) return;
    expect(await u.swap(prepared)).toBe('swapped');
    expect(readFileSync(executable)).toEqual(NEW_BYTES);
    expect(readFileSync(u.paths.previous)).toEqual(OLD_BYTES);
    expect(leftovers()).toEqual(['shakti-tally-connector.previous.exe']);
    expect(u.report()).toBeUndefined();
  });

  it('is checked once a day', async () => {
    let now = new Date('2026-11-29T00:00:00Z');
    const u = new Updater({
      client: { release: () => Promise.resolve(undefined) },
      state: { getState: (k) => state.get(k), setState: (k, v) => void state.set(k, v) },
      log: createMemoryLog(),
      settings: FAST,
      currentVersion: RUNNING,
      executable,
      publicKeys: [keys.publicPem],
      now: () => now,
    });
    expect(u.due()).toBe(true);
    await u.prepare();
    now = new Date(now.getTime() + FAST.updateCheckEveryMs - 1);
    expect(u.due()).toBe(false);
    now = new Date(now.getTime() + 1);
    expect(u.due()).toBe(true);
  });
});

describe('nothing installs without a verified signature and a newer version', () => {
  it('refuses a signature made with another key, before downloading anything', async () => {
    answer = releaseAnswer(releaseKeys(), NEW, NEW_BYTES);
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(host.requests).toEqual([]);
    expect(u.report()).toEqual({ version: NEW, problem: 'bad_signature' });
    expect(readFileSync(executable)).toEqual(OLD_BYTES);
    expect(leftovers()).toEqual([]);
  });

  it('refuses a signature over another version: a release is never offered under a new number', async () => {
    const signedForOld = releaseAnswer(keys, '0.0.9', NEW_BYTES);
    answer = { ...releaseAnswer(keys, NEW, NEW_BYTES), signature: signedForOld.signature };
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(u.report()).toEqual({ version: NEW, problem: 'bad_signature' });
  });

  it('installs nothing while the build holds no release key', async () => {
    const { u } = updater({ publicKeys: [] });
    expect(await u.prepare()).toBeUndefined();
    expect(u.report()).toEqual({ version: NEW, problem: 'bad_signature' });
    expect(host.requests).toEqual([]);
  });

  it('refuses a file whose SHA-256 is not the one signed, and keeps nothing of it', async () => {
    // Signed correctly, but over another file's hash: the download is not that file.
    answer = releaseAnswer(keys, NEW, NEW_BYTES, { sha256: sha256Of(Buffer.from('another file')) });
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(host.requests.length).toBeGreaterThan(0);
    expect(u.report()).toEqual({ version: NEW, problem: 'wrong_hash' });
    expect(leftovers()).toEqual([]);
    expect(launched).toEqual([]);
  });

  it.each(['0.1.0', '0.0.9'])('leaves a version not newer (%s) alone', async (version) => {
    answer = releaseAnswer(keys, version, NEW_BYTES);
    host.files.set(version, NEW_BYTES);
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(host.requests).toEqual([]);
    expect(u.report()).toBeUndefined();
  });

  it('does nothing when the BOS has no release, or does not answer', async () => {
    answer = undefined;
    expect(await updater().u.prepare()).toBeUndefined();
    const failing = new Updater({
      client: { release: () => Promise.reject(new Error('down')) },
      state: { getState: (k) => state.get(k), setState: (k, v) => void state.set(k, v) },
      log: createMemoryLog(),
      settings: FAST,
      currentVersion: RUNNING,
      executable,
      publicKeys: [keys.publicPem],
    });
    expect(await failing.prepare()).toBeUndefined();
    expect(failing.report()).toBeUndefined();
  });
});

describe('the folder the connector runs from', () => {
  it('downloads nothing while another account may write it', async () => {
    unsafe = ['C:\\ProgramData\\ShaktiTallyConnector\\bin S-1-5-32-545'];
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(host.requests).toEqual([]);
    expect(u.report()).toEqual({ version: NEW, problem: 'folder_unsafe' });
    expect(leftovers()).toEqual([]);
  });

  it('swaps nothing when it became writable after the trial, and the running version stays', async () => {
    const { u } = updater();
    const prepared = await u.prepare();
    if (prepared === undefined) throw new Error('expected a release');
    expect(await u.trial(prepared)).toBe('passed');
    unsafe = ['bin S-1-5-11'];
    expect(await u.swap(prepared)).toBe('folder_unsafe');
    expect(readFileSync(executable)).toEqual(OLD_BYTES);
    expect(existsSync(u.paths.previous)).toBe(false);
  });
});

describe('the download is bounded', () => {
  it('downloads only from the release page of the repository', async () => {
    answer = releaseAnswer(keys, NEW, NEW_BYTES, {
      url: 'https://example.com/shakti-tally-connector.exe',
    });
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(u.report()).toEqual({ version: NEW, problem: 'bad_url' });
    expect(host.requests).toEqual([]);
  });

  it('follows a redirect only to GitHub’s download host', async () => {
    host.knobs.redirectTo = 'https://downloads.example.com/assets/0.2.0';
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(u.report()).toEqual({ version: NEW, problem: 'bad_url' });
    expect(host.requests.some((r) => r.startsWith('refused'))).toBe(false);
    expect(leftovers()).toEqual([]);
  });

  it('removes an interrupted download and reports it', async () => {
    host.knobs.cutAfter = 100;
    const { u } = updater();
    expect(await u.prepare()).toBeUndefined();
    expect(u.report()).toEqual({ version: NEW, problem: 'download_failed' });
    expect(leftovers()).toEqual([]);
  });

  it('refuses a file over the size cap, declared or not', async () => {
    const small = { downloadMaxBytes: 1024 };
    expect(await updater({ settings: small }).u.prepare()).toBeUndefined();
    expect(updater().u.report()).toEqual({ version: NEW, problem: 'too_large' });
    host.knobs.noLength = true;
    expect(await updater({ settings: small }).u.prepare()).toBeUndefined();
    expect(updater().u.report()).toEqual({ version: NEW, problem: 'too_large' });
    expect(leftovers()).toEqual([]);
  });
});

describe('a new version that fails is rolled back', () => {
  it.each([
    ['crashes', 'failed_to_start'],
    ['hangs', 'no_heartbeat'],
    ['wrongVersion', 'failed_to_start'],
  ] as const)(
    'a trial that %s is never swapped in (%s)',
    async (kind, problem) => {
      const { u } = updater({ launch: trialAs(kind) });
      const prepared = await u.prepare();
      expect(prepared).toBeDefined();
      if (prepared === undefined) return;
      const result = await u.trial(prepared);
      expect(result).toBe(problem);
      if (result === 'passed') return;
      u.discard(prepared, result);
      expect(readFileSync(executable)).toEqual(OLD_BYTES);
      expect(leftovers()).toEqual([]);
      expect(u.report()).toEqual({ version: NEW, problem });
    },
    10_000,
  );

  it('a release that keeps failing is tried at most three times, then left until a newer one', async () => {
    host.knobs.cutAfter = 10;
    for (let attempt = 1; attempt <= FAST.updateMaxAttempts; attempt += 1) {
      expect(await updater().u.prepare()).toBeUndefined();
    }
    const before = host.requests.length;
    expect(await updater().u.prepare()).toBeUndefined();
    expect(host.requests.length).toBe(before);
    // A newer release is tried afresh.
    host.knobs.cutAfter = undefined;
    host.files.set('0.3.0', NEW_BYTES);
    answer = releaseAnswer(keys, '0.3.0', NEW_BYTES);
    expect((await updater().u.prepare())?.version).toBe('0.3.0');
  });

  it('a version swapped in that starts again and again without a heartbeat puts the last good one back', async () => {
    const { u } = updater();
    const prepared = await u.prepare();
    if (prepared === undefined) throw new Error('expected a release');
    expect(await u.trial(prepared)).toBe('passed');
    await u.swap(prepared);
    // WinSW starts the new version; it never reaches the BOS.
    const started = updater({ version: NEW }).u;
    for (let start = 1; start <= FAST.updateMaxStarts; start += 1) {
      expect(started.onStart()).toBe('running');
    }
    expect(started.onStart()).toBe('rolled_back');
    expect(readFileSync(executable)).toEqual(OLD_BYTES);
    expect(existsSync(started.paths.failed)).toBe(true);
    // The last good version starts, clears the failed file and reports the rollback.
    const restored = updater().u;
    expect(restored.onStart()).toBe('running');
    expect(existsSync(restored.paths.failed)).toBe(false);
    expect(restored.report()).toEqual({ version: NEW, problem: 'rolled_back' });
  });

  it('a version swapped in that reaches the BOS is kept, and its report goes', async () => {
    state.set('update_report', JSON.stringify({ version: NEW, problem: 'download_failed' }));
    const { u } = updater();
    const prepared = await u.prepare();
    if (prepared === undefined) throw new Error('expected a release');
    await u.swap(prepared);
    const started = updater({ version: NEW }).u;
    expect(started.onStart()).toBe('running');
    started.confirmed();
    for (let start = 0; start <= FAST.updateMaxStarts; start += 1) {
      expect(started.onStart()).toBe('running');
    }
    expect(readFileSync(executable)).toEqual(NEW_BYTES);
    expect(updater({ version: NEW }).u.report()).toBeUndefined();
  });
});
