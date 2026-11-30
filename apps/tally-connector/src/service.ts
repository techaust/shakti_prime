import { BosClient } from './client';
import type { ConnectorConfig } from './config';
import { errorKind, type Log } from './log';
import { Outbox } from './outbox';
import { Scheduler, SYSTEM_TIMERS, type Timers } from './scheduler';
import { CONNECTOR_VERSION, type Settings } from './settings';
import { Syncer } from './sync';
import { TallyReader } from './tally/reader';
import type { FolderGuard } from './folder-guard';
import { RESTART_EXIT_CODE, Updater, writeTrialMarker, type Launch } from './updater';

/**
 * The service as WinSW runs it (`run`): the sync on its scheduler and, when the connector runs as
 * its packaged executable, the daily self-update (TC4, `updater.ts`). A release that downloads and
 * verifies is tried while the sync is stopped; if the trial passes the files are swapped and the
 * service ends with `RESTART_EXIT_CODE` for WinSW to start the new version, else the sync carries
 * on with this one. A version just swapped in must get a heartbeat answered by the BOS within
 * `trialTimeoutMs` of its start, as its trial did, or it puts the last good version back and ends
 * for WinSW to start that one. A trial run (`TALLY_CONNECTOR_TRIAL` set) syncs as usual until the
 * BOS answers its first heartbeat, writes the marker its parent waits for and ends.
 */

export interface ServiceOptions {
  config: ConnectorConfig;
  outboxPath: string;
  tallyUrl: string;
  log: Log;
  settings: Settings;
  /** The executable to update in place; undefined when not run as the packaged executable. */
  executable: string | undefined;
  /** In a trial run, the file to write once the BOS answered a heartbeat. */
  trialMarker: string | undefined;
  /** The release keys, as SPKI PEM. */
  publicKeys: readonly string[];
  /** Settles when the service is asked to stop. */
  stopped: Promise<void>;
  /** The version this process runs; the build's own unless a test says otherwise. */
  version?: string;
  fetch?: typeof fetch;
  launch?: Launch;
  /** The check that the executable's folder is locked; the platform's by default. */
  guard?: FolderGuard;
  timers?: Timers;
  now?: () => Date;
}

/** Runs until asked to stop (0), or until a new version is to start (`RESTART_EXIT_CODE`). */
export async function runService(options: ServiceOptions): Promise<number> {
  const { config, log, settings } = options;
  const timers = options.timers ?? SYSTEM_TIMERS;
  const version = options.version ?? CONNECTOR_VERSION;
  let outbox = new Outbox(options.outboxPath);
  const client = new BosClient({
    baseUrl: config.bosUrl,
    connectorId: config.connectorId,
    key: config.key,
    settings,
    log,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
  });
  const updater = new Updater({
    client,
    // Read through the current outbox, which a trial closes and opens again.
    state: {
      getState: (key) => outbox.getState(key),
      setState: (key, value) => {
        outbox.setState(key, value);
      },
    },
    log,
    settings,
    currentVersion: version,
    executable: options.executable ?? '',
    publicKeys: options.publicKeys,
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.launch === undefined ? {} : { launch: options.launch }),
    ...(options.guard === undefined ? {} : { guard: options.guard }),
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  const reader = new TallyReader({ url: options.tallyUrl, settings, log });
  const syncerWith = (onHeartbeat: (answered: boolean) => void) =>
    new Syncer({
      companies: config.companies,
      reader,
      client,
      outbox,
      log,
      settings,
      connectorVersion: version,
      updateReport: () => updater.report(),
      onHeartbeat,
      ...(options.now === undefined ? {} : { now: options.now }),
    });

  // A trial run: proves it starts and reaches the BOS, then ends.
  if (options.trialMarker !== undefined) {
    const marker = options.trialMarker;
    // Set from the heartbeat's callback, so kept in an object TypeScript does not narrow.
    const trial = { passed: false };
    let answered: () => void = () => undefined;
    const reached = new Promise<void>((resolve) => {
      answered = resolve;
    });
    const scheduler = new Scheduler(
      syncerWith((ok) => {
        if (!ok || trial.passed) return;
        trial.passed = true;
        writeTrialMarker(marker, version);
        answered();
      }),
      settings,
      log,
      timers,
    );
    scheduler.start();
    await Promise.race([reached, options.stopped]);
    await scheduler.stop();
    outbox.close();
    return trial.passed ? 0 : 1;
  }

  const updating = options.executable !== undefined;
  if (updating && updater.onStart() === 'rolled_back') {
    outbox.close();
    return RESTART_EXIT_CODE;
  }
  // The stop request and the deadline below wake the loop's wait; set once the service is asked to
  // stop, read after a trial, which may outlast the request.
  const alarm = new Alarm(timers, options.stopped);
  // A version just swapped in has the trial's time to reach the BOS, or the last good one goes back.
  if (updating && updater.awaitingConfirmation()) alarm.setDeadline(settings.trialTimeoutMs);
  // Whether the BOS answered the last heartbeat, set from the heartbeat's callback.
  const bos = { answered: false };
  const startSync = (): Scheduler => {
    const scheduler = new Scheduler(
      syncerWith((ok) => {
        bos.answered = ok;
        if (ok && updating) {
          updater.confirmed();
          alarm.clearDeadline();
        }
      }),
      settings,
      log,
      timers,
    );
    scheduler.start();
    return scheduler;
  };
  let scheduler = startSync();

  for (;;) {
    const woke = await alarm.wait(settings.updateLookEveryMs);
    if (woke === 'stopped') break;
    if (woke === 'deadline') {
      if (!updater.awaitingConfirmation()) continue;
      await scheduler.stop();
      if (updater.rollBack('no_heartbeat') === 'rolled_back') {
        outbox.close();
        return RESTART_EXIT_CODE;
      }
      scheduler = startSync();
      continue;
    }
    // Only while the BOS answers: a trial during an outage could not pass.
    if (!updating || !bos.answered || !updater.due()) continue;
    let prepared;
    try {
      prepared = await updater.prepare();
    } catch (error) {
      log.error('update_check_failed', { kind: errorKind(error) });
      continue;
    }
    if (prepared === undefined) continue;
    await scheduler.stop();
    outbox.close();
    const result = await updater.trial(prepared);
    outbox = new Outbox(options.outboxPath);
    if (alarm.stopped) {
      // Stopped while the trial ran: nothing is swapped; the next day's check starts afresh.
      updater.discard(prepared, undefined);
      outbox.close();
      return 0;
    }
    if (result === 'passed') {
      try {
        if ((await updater.swap(prepared)) === 'swapped') {
          outbox.close();
          return RESTART_EXIT_CODE;
        }
        updater.discard(prepared, 'folder_unsafe');
      } catch (error) {
        log.error('update_swap_failed', { kind: errorKind(error) });
        updater.discard(prepared, 'failed_to_start');
      }
    } else {
      updater.discard(prepared, result);
    }
    bos.answered = false;
    scheduler = startSync();
  }
  alarm.clearDeadline();
  await scheduler.stop();
  outbox.close();
  return 0;
}

/**
 * The update loop's wait: `ms`, or less when the service is asked to stop or the deadline passes.
 * It listens to the stop request once, for the service's life, and the deadline is a timer, so no
 * wait adds a listener however many hours the service runs; an event that comes while the loop is
 * busy (a download, a trial) is kept for its next wait. No timer outlives a wait or a cleared
 * deadline.
 */
export class Alarm {
  private stopRequested = false;
  private deadlinePassed = false;
  private deadlineHandle: unknown;
  private wake: ((why: 'stopped' | 'deadline') => void) | undefined;

  constructor(
    private readonly timers: Timers,
    stopped: Promise<void>,
  ) {
    void stopped.then(() => {
      this.stopRequested = true;
      this.wake?.('stopped');
    });
  }

  /** True once the service is asked to stop. */
  get stopped(): boolean {
    return this.stopRequested;
  }

  /** Wakes the wait with `deadline` in `ms`, unless cleared first. */
  setDeadline(ms: number): void {
    this.clearDeadline();
    this.deadlineHandle = this.timers.setTimeout(() => {
      this.deadlineHandle = undefined;
      this.deadlinePassed = true;
      this.wake?.('deadline');
    }, ms);
  }

  /** Clears the deadline, and a passed one the loop has not yet seen. */
  clearDeadline(): void {
    if (this.deadlineHandle !== undefined) this.timers.clearTimeout(this.deadlineHandle);
    this.deadlineHandle = undefined;
    this.deadlinePassed = false;
  }

  wait(ms: number): Promise<'woke' | 'stopped' | 'deadline'> {
    if (this.stopRequested) return Promise.resolve('stopped');
    if (this.deadlinePassed) {
      this.deadlinePassed = false;
      return Promise.resolve('deadline');
    }
    return new Promise((resolve) => {
      const handle = this.timers.setTimeout(() => {
        this.wake = undefined;
        resolve('woke');
      }, ms);
      this.wake = (why) => {
        this.timers.clearTimeout(handle);
        this.wake = undefined;
        if (why === 'deadline') this.deadlinePassed = false;
        resolve(why);
      };
    });
  }
}
