import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createMemoryLog } from '../src/log';
import { Alarm, runService, type ServiceOptions } from '../src/service';
import { SYSTEM_TIMERS } from '../src/scheduler';
import type { Settings } from '../src/settings';
import { RESTART_EXIT_CODE, type Launch } from '../src/updater';
import { FixtureTally } from './fixture-tally';
import { COMPANIES, CONNECTOR_ID, FAST, KEY, removeInTries, tempDir } from './harness';
import { ReleaseHost, releaseAnswer, releaseKeys } from './release-host';
import { StubBos } from './stub-bos';

// TC4 the service with its self-update (docs/03-roadmap-appendix/phase5.md §9.2): a trial run ends
// once the BOS answered its heartbeat, and only then; the service installs a verified release that
// passes its trial and ends for WinSW to start it; a release that fails is reported with the next
// heartbeat while the running version carries on. A case that starts a service has a limit of its
// own: it opens SQLite files and may start a Node process, slow on a busy Windows machine.

const OLD_BYTES = Buffer.from('the running connector');
const NEW_BYTES = Buffer.from('the new connector');
const keys = releaseKeys();

const QUICK: Settings = {
  ...FAST,
  heartbeatEveryMs: 50,
  readEveryMs: 50,
  updateLookEveryMs: 30,
  trialTimeoutMs: 2_000,
};

let tally: FixtureTally;
let bos: StubBos;
let host: ReleaseHost;
let dir: { dir: string; remove: () => void };
let executable: string;
/** Ends the services a case left running on the usual options, as one that ran out of time does. */
let endServices: () => void;
let ended: Promise<void>;

/** GitHub's hosts to the release host, everything else (the stub BOS) as it is. */
const fetchBoth: typeof fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  return url.protocol === 'https:' ? host.fetch(input, init) : fetch(input, init);
};

function options(overrides: Partial<ServiceOptions>): ServiceOptions {
  return {
    config: {
      bosUrl: bos.url,
      connectorId: CONNECTOR_ID,
      key: KEY,
      companies: COMPANIES,
    },
    outboxPath: join(dir.dir, 'outbox.sqlite'),
    tallyUrl: tally.url,
    log: createMemoryLog(),
    settings: QUICK,
    executable: undefined,
    trialMarker: undefined,
    publicKeys: [keys.publicPem],
    stopped: ended,
    version: '0.1.0',
    fetch: fetchBoth,
    // The temporary folder stands in for the locked install folder.
    guard: { problems: () => Promise.resolve([]) },
    ...overrides,
  };
}

const trialPasses: Launch = (_file, env) =>
  spawn(
    process.execPath,
    [
      '-e',
      `require('node:fs').writeFileSync(process.env.TALLY_CONNECTOR_TRIAL, JSON.stringify({ version: '0.2.0' }))`,
    ],
    { env, stdio: 'ignore' },
  );

beforeEach(async () => {
  ended = new Promise<void>((resolve) => {
    endServices = resolve;
  });
  tally = new FixtureTally();
  for (const company of COMPANIES) tally.addCompany(company.name);
  await tally.start();
  bos = new StubBos(CONNECTOR_ID, KEY);
  await bos.start();
  host = new ReleaseHost();
  await host.start();
  host.files.set('0.2.0', NEW_BYTES);
  dir = tempDir();
  executable = join(dir.dir, 'shakti-tally-connector.exe');
  writeFileSync(executable, OLD_BYTES);
});

afterEach(async () => {
  endServices();
  await tally.close();
  await bos.close();
  await host.close();
  await removeInTries(dir.remove);
});

describe('a trial run', () => {
  it('ends once the BOS answered its heartbeat, leaving the marker its parent waits for', async () => {
    const marker = join(dir.dir, 'update-trial.json');
    const code = await runService(options({ trialMarker: marker, version: '0.2.0' }));
    expect(code).toBe(0);
    expect(JSON.parse(readFileSync(marker, 'utf8'))).toEqual({ version: '0.2.0' });
    expect(bos.heartbeats[0]?.connectorVersion).toBe('0.2.0');
  }, 30_000);

  it('leaves no marker while the BOS does not answer', async () => {
    bos.knobs.down = true;
    const marker = join(dir.dir, 'update-trial.json');
    let stop: () => void = () => undefined;
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    setTimeout(stop, 300);
    expect(await runService(options({ trialMarker: marker, stopped }))).toBe(1);
    expect(existsSync(marker)).toBe(false);
  }, 30_000);
});

describe('the service’s self-update', () => {
  it('installs a verified release that passes its trial, and ends for WinSW to start it', async () => {
    bos.latestRelease = releaseAnswer(keys, '0.2.0', NEW_BYTES);
    const code = await runService(options({ executable, launch: trialPasses }));
    expect(code).toBe(RESTART_EXIT_CODE);
    expect(readFileSync(executable)).toEqual(NEW_BYTES);
    expect(readFileSync(join(dir.dir, 'shakti-tally-connector.previous.exe'))).toEqual(OLD_BYTES);
  }, 30_000);

  it('keeps the running version and reports a release whose signature fails', async () => {
    bos.latestRelease = releaseAnswer(releaseKeys(), '0.2.0', NEW_BYTES);
    let stop: () => void = () => undefined;
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    const running = runService(options({ executable, launch: trialPasses, stopped }));
    for (let i = 0; i < 100 && !bos.heartbeats.some((h) => h.update !== undefined); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    stop();
    expect(await running).toBe(0);
    expect(bos.heartbeats.find((h) => h.update !== undefined)?.update).toEqual({
      version: '0.2.0',
      problem: 'bad_signature',
    });
    expect(readFileSync(executable)).toEqual(OLD_BYTES);
    expect(host.requests).toEqual([]);
  }, 30_000);

  it('puts the last good version back when the version swapped in runs but never reaches the BOS', async () => {
    bos.latestRelease = releaseAnswer(keys, '0.2.0', NEW_BYTES);
    expect(await runService(options({ executable, launch: trialPasses }))).toBe(RESTART_EXIT_CODE);
    // WinSW starts the new version; it runs, but the BOS answers none of its heartbeats.
    bos.knobs.down = true;
    const started = Date.now();
    const code = await runService(
      options({ executable, version: '0.2.0', settings: { ...QUICK, trialTimeoutMs: 400 } }),
    );
    expect(code).toBe(RESTART_EXIT_CODE);
    expect(Date.now() - started).toBeGreaterThanOrEqual(350);
    expect(readFileSync(executable)).toEqual(OLD_BYTES);
    // The last good version starts and reports the rollback once the BOS answers again.
    bos.knobs.down = false;
    let stop: () => void = () => undefined;
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    const running = runService(options({ executable, stopped }));
    for (let i = 0; i < 100 && !bos.heartbeats.some((h) => h.update !== undefined); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    stop();
    expect(await running).toBe(0);
    expect(bos.heartbeats.find((h) => h.update !== undefined)?.update).toEqual({
      version: '0.2.0',
      problem: 'rolled_back',
    });
  }, 30_000);

  it('keeps the version swapped in once the BOS answers it within the trial’s time', async () => {
    bos.latestRelease = releaseAnswer(keys, '0.2.0', NEW_BYTES);
    expect(await runService(options({ executable, launch: trialPasses }))).toBe(RESTART_EXIT_CODE);
    let stop: () => void = () => undefined;
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    // Past the time limit, then stopped: still the new version.
    setTimeout(stop, 900);
    const code = await runService(
      options({
        executable,
        version: '0.2.0',
        stopped,
        settings: { ...QUICK, trialTimeoutMs: 400 },
      }),
    );
    expect(code).toBe(0);
    expect(readFileSync(executable)).toEqual(NEW_BYTES);
  }, 30_000);

  it('never replaces itself when not run as the packaged executable', async () => {
    bos.latestRelease = releaseAnswer(keys, '0.2.0', NEW_BYTES);
    let stop: () => void = () => undefined;
    const stopped = new Promise<void>((resolve) => {
      stop = resolve;
    });
    setTimeout(stop, 300);
    expect(await runService(options({ stopped, launch: trialPasses }))).toBe(0);
    expect(host.requests).toEqual([]);
    expect(bos.calls).not.toContain('GET /api/v1/connector/tally/release');
  }, 30_000);
});

/** A stop request that counts the listeners attached to it. */
function countedStop(): { stopped: Promise<void>; stop: () => void; listeners: () => number } {
  let stop: () => void = () => undefined;
  const stopped = new Promise<void>((resolve) => {
    stop = resolve;
  });
  let listeners = 0;
  const then = stopped.then.bind(stopped);
  stopped.then = ((onFulfilled, onRejected) => {
    listeners += 1;
    return then(onFulfilled, onRejected);
  }) as typeof stopped.then;
  return { stopped, stop, listeners: () => listeners };
}

describe('the update loop’s wait', () => {
  it('many waits leave one listener on the stop request, for a running and a confirmed version', async () => {
    bos.latestRelease = releaseAnswer(keys, '0.2.0', NEW_BYTES);
    expect(await runService(options({ executable, launch: trialPasses }))).toBe(RESTART_EXIT_CODE);
    // The new version, confirmed by the BOS, then waits many times (every 30 ms here, hourly in use).
    const counted = countedStop();
    const running = runService(options({ executable, version: '0.2.0', stopped: counted.stopped }));
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(counted.listeners()).toBe(1);
    counted.stop();
    expect(await running).toBe(0);
    expect(readFileSync(executable)).toEqual(NEW_BYTES);
  }, 30_000);

  it('keeps a deadline that passes while the loop is busy, and a cleared one never wakes it', async () => {
    const counted = countedStop();
    const alarm = new Alarm(SYSTEM_TIMERS, counted.stopped);
    alarm.setDeadline(10);
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(await alarm.wait(5_000)).toBe('deadline');
    expect(await alarm.wait(20)).toBe('woke');
    alarm.setDeadline(10);
    alarm.clearDeadline();
    for (let i = 0; i < 20; i += 1) expect(await alarm.wait(1)).toBe('woke');
    expect(await alarm.wait(30)).toBe('woke');
    const waiting = alarm.wait(60_000);
    counted.stop();
    expect(await waiting).toBe('stopped');
    expect(await alarm.wait(60_000)).toBe('stopped');
    expect(counted.listeners()).toBe(1);
  });
});
