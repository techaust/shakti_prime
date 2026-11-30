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
  // A version just swapped in has the trial's time to reach the BOS, or the last good one goes back.
  let confirmBy =
    updating && updater.awaitingConfirmation()
      ? deadline(timers, settings.trialTimeoutMs)
      : undefined;
  // Whether the BOS answered the last heartbeat, set from the heartbeat's callback.
  const bos = { answered: false };
  const startSync = (): Scheduler => {
    const scheduler = new Scheduler(
      syncerWith((ok) => {
        bos.answered = ok;
        if (ok && updating) {
          updater.confirmed();
          confirmBy?.cancel();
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
  // Set once the service is asked to stop, read after a trial, which may outlast the request.
  const stop = { requested: false };
  void options.stopped.then(() => {
    stop.requested = true;
  });

  for (;;) {
    const woke = await wait(
      timers,
      settings.updateLookEveryMs,
      options.stopped,
      confirmBy?.reached,
    );
    if (woke === 'stopped') break;
    if (woke === 'deadline') {
      confirmBy = undefined;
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
    if (stop.requested) {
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
  confirmBy?.cancel();
  await scheduler.stop();
  outbox.close();
  return 0;
}

/** A time limit that settles `reached` at `ms` unless cancelled first; cancelled, it never settles. */
function deadline(timers: Timers, ms: number): { reached: Promise<void>; cancel: () => void } {
  let handle: unknown;
  const reached = new Promise<void>((resolve) => {
    handle = timers.setTimeout(resolve, ms);
  });
  return {
    reached,
    cancel: () => {
      timers.clearTimeout(handle);
    },
  };
}

/**
 * Waits `ms`, or less when the service is asked to stop or `limit` is reached; the timer never
 * outlives the wait.
 */
function wait(
  timers: Timers,
  ms: number,
  stopped: Promise<void>,
  limit: Promise<void> | undefined,
): Promise<'woke' | 'stopped' | 'deadline'> {
  return new Promise((resolve) => {
    const handle = timers.setTimeout(() => {
      resolve('woke');
    }, ms);
    const end = (why: 'stopped' | 'deadline') => {
      timers.clearTimeout(handle);
      resolve(why);
    };
    void stopped.then(() => {
      end('stopped');
    });
    void limit?.then(() => {
      end('deadline');
    });
  });
}
