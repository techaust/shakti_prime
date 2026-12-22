import {
  compareSemver,
  SemverSchema,
  tallyConnectorReleaseUrl,
  type TallyUpdateProblem,
} from '@shakti/contracts';
import { spawn as spawnProcess, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  createReadStream,
  existsSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { BosClient } from './client';
import { DownloadFailed, downloadRelease } from './download';
import { platformGuard, type FolderGuard } from './folder-guard';
import { errorKind, logId, type Log } from './log';
import { verifyRelease } from './release-signing';
import type { Settings } from './settings';

/**
 * The connector's self-update (docs/03-roadmap-appendix/phase5.md §2 question 2, §9.2). Once a day
 * it asks the BOS for the latest release and installs it only when every check passes, in order:
 * - the version is newer than the one it runs (never a downgrade);
 * - the address is the release's own on the repository's GitHub release page;
 * - CI's Ed25519 signature verifies over the version and the SHA-256 with a release key the
 *   connector was built with (`release-key.ts`);
 * - the executable's folder is locked to SYSTEM, the Administrators and the service's own account
 *   (`folder-guard.ts`), checked before the download and again before the swap;
 * - the download, bounded in size and time, has that SHA-256.
 * The new file then runs as a trial while this version waits, stopped, once the folder is checked
 * again and the file on disk hashed again: it must start and get the BOS's answer to a heartbeat
 * within `trialTimeoutMs`, or it is removed and this version carries on. Only after a trial passes
 * are the files swapped beside the running one, the swap recorded first, the last good version
 * kept as `<name>.previous`, and the process ends for WinSW to start the new one. A new version
 * that then gets no heartbeat answered within `trialTimeoutMs` of its start, or starts
 * `updateMaxStarts` times without one, puts the last good version back. Every failure is kept in
 * the outbox's state and reported with each heartbeat until a later release installs; a release is
 * tried at most `updateMaxAttempts` times, a day apart, counting only failures of the release
 * itself (a folder another account may write is the office computer's, not the release's).
 */

export type UpdateSettings = Pick<
  Settings,
  | 'updateCheckEveryMs'
  | 'downloadMaxBytes'
  | 'downloadTimeoutMs'
  | 'trialTimeoutMs'
  | 'updateMaxAttempts'
  | 'updateMaxStarts'
>;

/** The exit code that asks WinSW to start the service again (`onfailure` restarts it). */
export const RESTART_EXIT_CODE = 75;

/** The environment variable naming the file a trial run writes once the BOS answered it. */
export const TRIAL_ENV = 'TALLY_CONNECTOR_TRIAL';

export interface UpdateReport {
  version: string;
  problem: TallyUpdateProblem;
}

/** The connector's persisted update facts: the outbox's key-value state. */
export interface UpdateState {
  getState(key: string): string | undefined;
  setState(key: string, value: string): void;
}

/** Starts a release's executable as a trial run; the default runs it as `<file> run`. */
export type Launch = (file: string, env: NodeJS.ProcessEnv) => ChildProcess;

export interface UpdaterOptions {
  client: Pick<BosClient, 'release'>;
  state: UpdateState;
  log: Log;
  settings: UpdateSettings;
  /** The version this process runs. */
  currentVersion: string;
  /** The executable this process runs from; the new one is put in its place. */
  executable: string;
  /** The Ed25519 release keys, as SPKI PEM. */
  publicKeys: readonly string[];
  fetch?: typeof fetch;
  launch?: Launch;
  now?: () => Date;
  /** Whether the executable's folder is locked to the service; the platform's check by default. */
  guard?: FolderGuard;
}

/** A release downloaded and verified, waiting for its trial. */
export interface PreparedRelease {
  version: string;
  /** The SHA-256 signed, lowercase hex: the trial hashes the file again before it runs it. */
  sha256: string;
  file: string;
}

const KEY_CHECKED = 'update_checked_at';
const KEY_REPORT = 'update_report';
const KEY_FAILED = 'update_failed';
const KEY_SWAPPED = 'update_swapped';

/**
 * Problems that are not the release's own, reported but not counted against its tries: the folder
 * is the office computer's to lock, and once it is locked the release is tried the next day.
 */
const NOT_THE_RELEASES: ReadonlySet<TallyUpdateProblem> = new Set(['folder_unsafe']);

interface Swapped {
  version: string;
  from: string;
  starts: number;
}

/** A stored JSON value, or undefined for none or one that does not read. */
function parsed(text: string | undefined): unknown {
  if (text === undefined || text === '') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

/** The executable's sibling with `suffix` before its extension (`x.exe` → `x.previous.exe`). */
export function sibling(executable: string, suffix: string): string {
  const ext = extname(executable);
  return join(dirname(executable), `${basename(executable, ext)}.${suffix}${ext}`);
}

const defaultLaunch: Launch = (file, env) =>
  spawnProcess(file, ['run'], { env, stdio: 'ignore', windowsHide: true });

/** The file's SHA-256 in lowercase hex, read from disk; undefined when it does not read. */
async function fileSha256(file: string): Promise<string | undefined> {
  const hash = createHash('sha256');
  try {
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  } catch {
    return undefined;
  }
  return hash.digest('hex');
}

/** Removes a file if it is there; one that cannot be removed is left (and logged by the caller). */
function removeQuietly(file: string): void {
  try {
    rmSync(file, { force: true });
  } catch {
    // Nothing more can be done here; the next download replaces it.
  }
}

export class Updater {
  private readonly now: () => Date;

  constructor(private readonly options: UpdaterOptions) {
    this.now = options.now ?? (() => new Date());
  }

  get paths() {
    const { executable } = this.options;
    return {
      download: sibling(executable, 'download'),
      next: sibling(executable, 'next'),
      previous: sibling(executable, 'previous'),
      failed: sibling(executable, 'failed'),
      trialMarker: join(dirname(executable), 'update-trial.json'),
    };
  }

  /** The last update that failed, for the heartbeat; none once a later release installs. */
  report(): UpdateReport | undefined {
    const report = parsed(this.options.state.getState(KEY_REPORT)) as UpdateReport | undefined;
    // A version this one has reached since, by another way, is no longer worth reporting.
    if (report === undefined || !SemverSchema.safeParse(report.version).success) return undefined;
    return compareSemver(report.version, this.options.currentVersion) > 0 ? report : undefined;
  }

  /** True when the last check is `updateCheckEveryMs` old, or there was none. */
  due(): boolean {
    const last = Number(this.options.state.getState(KEY_CHECKED) ?? 0);
    return this.now().getTime() - last >= this.options.settings.updateCheckEveryMs;
  }

  /**
   * Records a failure of `version`: reported with the heartbeat, and counted against it unless it
   * is not the release's own (`NOT_THE_RELEASES`).
   */
  fail(version: string, problem: TallyUpdateProblem): void {
    const { state, log } = this.options;
    const before = parsed(state.getState(KEY_FAILED)) as
      { version: string; attempts: number } | undefined;
    const earlier = before?.version === version ? before.attempts : 0;
    const attempts = NOT_THE_RELEASES.has(problem) ? earlier : earlier + 1;
    state.setState(KEY_FAILED, JSON.stringify({ version, attempts }));
    state.setState(KEY_REPORT, JSON.stringify({ version, problem } satisfies UpdateReport));
    log.error('update_failed', { version: logId(version), problem: logId(problem), attempts });
  }

  /**
   * Asks for the latest release and, when it is newer and every check passes, downloads and
   * verifies it; undefined when there is nothing to install or a check failed (recorded).
   */
  async prepare(): Promise<PreparedRelease | undefined> {
    const { client, state, log, settings, currentVersion, publicKeys } = this.options;
    state.setState(KEY_CHECKED, String(this.now().getTime()));
    let release;
    try {
      release = await client.release();
    } catch (error) {
      log.warn('update_check_failed', { kind: errorKind(error) });
      return undefined;
    }
    if (release === undefined) return undefined;
    const version = SemverSchema.safeParse(release.version);
    if (!version.success || compareSemver(version.data, currentVersion) <= 0) return undefined;
    const failed = parsed(state.getState(KEY_FAILED)) as
      { version: string; attempts: number } | undefined;
    if (failed?.version === version.data && failed.attempts >= settings.updateMaxAttempts) {
      return undefined;
    }
    if (release.url !== tallyConnectorReleaseUrl(version.data)) {
      this.fail(version.data, 'bad_url');
      return undefined;
    }
    const sha256 = release.sha256.toLowerCase();
    if (
      !/^[0-9a-f]{64}$/.test(sha256) ||
      !verifyRelease(publicKeys, version.data, sha256, release.signature)
    ) {
      this.fail(version.data, 'bad_signature');
      return undefined;
    }
    // Nothing is downloaded into a folder another account could write.
    if (!(await this.folderLocked())) {
      this.fail(version.data, 'folder_unsafe');
      return undefined;
    }
    const { download, next } = this.paths;
    try {
      const got = await downloadRelease({
        version: version.data,
        url: release.url,
        to: download,
        maxBytes: settings.downloadMaxBytes,
        timeoutMs: settings.downloadTimeoutMs,
        ...(this.options.fetch === undefined ? {} : { fetch: this.options.fetch }),
      });
      if (got.sha256 !== sha256) {
        removeQuietly(download);
        this.fail(version.data, 'wrong_hash');
        return undefined;
      }
      rmSync(next, { force: true });
      renameSync(download, next);
      log.info('update_ready', { bytes: got.bytes });
      return { version: version.data, sha256, file: next };
    } catch (error) {
      // Any failure here is reported and counted: a refused download by its reason, anything else
      // (a full disk, a file that cannot be renamed) as a failed download.
      removeQuietly(download);
      if (!(error instanceof DownloadFailed))
        log.error('update_prepare_failed', { kind: errorKind(error) });
      this.fail(version.data, error instanceof DownloadFailed ? error.reason : 'download_failed');
      return undefined;
    }
  }

  /**
   * Runs the new executable as a trial while this version is stopped: it passes when it writes,
   * once the BOS answered its heartbeat, the marker naming its version, and ends. Nothing runs
   * unless the folder is still locked (`folder_unsafe`) and the file on disk still has the SHA-256
   * signed (`wrong_hash`), since the hash was taken as the bytes arrived. A trial that stops
   * without the marker fails `failed_to_start`; one still running at `trialTimeoutMs` is ended and
   * fails `no_heartbeat`.
   */
  async trial(prepared: PreparedRelease): Promise<'passed' | TallyUpdateProblem> {
    if (!(await this.folderLocked())) return 'folder_unsafe';
    if ((await fileSha256(prepared.file)) !== prepared.sha256) {
      this.options.log.error('update_file_changed');
      return 'wrong_hash';
    }
    const { trialMarker } = this.paths;
    rmSync(trialMarker, { force: true });
    const launch = this.options.launch ?? defaultLaunch;
    let child: ChildProcess;
    try {
      child = launch(prepared.file, { ...process.env, [TRIAL_ENV]: trialMarker });
    } catch {
      return 'failed_to_start';
    }
    const ended = await new Promise<'exited' | 'timed_out'>((resolve) => {
      const timer = setTimeout(() => {
        resolve('timed_out');
      }, this.options.settings.trialTimeoutMs);
      const done = () => {
        clearTimeout(timer);
        resolve('exited');
      };
      child.once('exit', done);
      child.once('error', done);
    });
    if (ended === 'timed_out') {
      child.kill();
      await new Promise<void>((resolve) => {
        if (child.exitCode !== null || child.signalCode !== null) resolve();
        else
          child.once('exit', () => {
            resolve();
          });
      });
    }
    const marker = parsed(
      existsSync(trialMarker) ? readFileSync(trialMarker, 'utf8') : undefined,
    ) as { version?: unknown } | undefined;
    rmSync(trialMarker, { force: true });
    if (marker?.version === prepared.version) return 'passed';
    return ended === 'timed_out' ? 'no_heartbeat' : 'failed_to_start';
  }

  /**
   * A trial that failed, or one cut short by the service stopping (no problem): the file goes,
   * and this version carries on.
   */
  discard(prepared: PreparedRelease, problem: TallyUpdateProblem | undefined): void {
    rmSync(prepared.file, { force: true });
    if (problem !== undefined) this.fail(prepared.version, problem);
  }

  /**
   * True when no account but SYSTEM, the Administrators and the service can write the folder; a
   * check that fails counts as unsafe.
   */
  private async folderLocked(): Promise<boolean> {
    const guard = this.options.guard ?? platformGuard();
    let problems: string[];
    try {
      problems = await guard.problems(this.options.executable);
    } catch (error) {
      this.options.log.error('update_folder_unread', { kind: errorKind(error) });
      return false;
    }
    if (problems.length > 0)
      this.options.log.error('update_folder_unsafe', { accounts: problems.length });
    return problems.length === 0;
  }

  /**
   * Puts the trialled file in the running one's place, keeping the running one as the last good
   * version, once the folder is checked again to be locked (`folder_unsafe` otherwise: nothing is
   * swapped). The swap is recorded before the files move, so a power cut after the renames still
   * finds the new version watched; one before them leaves a record naming a version that is not
   * running, which the old version clears at its start (`onStart()`). Windows lets a running
   * executable be renamed, never overwritten; a failed second step puts the first back and clears
   * the record.
   */
  async swap(prepared: PreparedRelease): Promise<'swapped' | 'folder_unsafe'> {
    const { executable, state, log, currentVersion } = this.options;
    if (!(await this.folderLocked())) return 'folder_unsafe';
    const { previous } = this.paths;
    state.setState(
      KEY_SWAPPED,
      JSON.stringify({
        version: prepared.version,
        from: currentVersion,
        starts: 0,
      } satisfies Swapped),
    );
    try {
      rmSync(previous, { force: true });
      renameSync(executable, previous);
      try {
        renameSync(prepared.file, executable);
      } catch (error) {
        renameSync(previous, executable);
        throw error;
      }
    } catch (error) {
      state.setState(KEY_SWAPPED, '');
      throw error;
    }
    log.info('update_installed');
    return 'swapped';
  }

  /** The swap waiting for this version's first answered heartbeat, if any. */
  private swapped(): Swapped | undefined {
    const swapped = parsed(this.options.state.getState(KEY_SWAPPED)) as Swapped | undefined;
    return swapped?.version === this.options.currentVersion ? swapped : undefined;
  }

  /** True while this version was just swapped in and the BOS has not yet answered its heartbeat. */
  awaitingConfirmation(): boolean {
    return this.swapped() !== undefined;
  }

  /**
   * At every start: a newly installed version counts its start, and after `updateMaxStarts` starts
   * without a heartbeat the BOS answered puts the last good version back (`rolled_back`: the
   * process then ends for WinSW to start it).
   */
  onStart(): 'running' | 'rolled_back' {
    const { state, settings } = this.options;
    rmSync(this.paths.failed, { force: true });
    if (parsed(state.getState(KEY_SWAPPED)) === undefined) return 'running';
    const swapped = this.swapped();
    if (swapped === undefined) {
      state.setState(KEY_SWAPPED, '');
      return 'running';
    }
    const starts = swapped.starts + 1;
    if (starts <= settings.updateMaxStarts) {
      state.setState(KEY_SWAPPED, JSON.stringify({ ...swapped, starts } satisfies Swapped));
      return 'running';
    }
    return this.rollBack('starts');
  }

  /**
   * Puts the last good version back in place of this newly installed one, which failed
   * (`rolled_back`, reported and counted): after too many starts, or when the BOS answered no
   * heartbeat within `trialTimeoutMs` of its start. The process then ends for WinSW to start the
   * last good version. Without a last good version on disk this version keeps running.
   */
  rollBack(why: 'starts' | 'no_heartbeat'): 'running' | 'rolled_back' {
    const { state, currentVersion, executable, log } = this.options;
    if (this.swapped() === undefined) return 'running';
    if (!existsSync(this.paths.previous)) {
      log.error('update_no_previous', { why: logId(why) });
      return 'running';
    }
    renameSync(executable, this.paths.failed);
    renameSync(this.paths.previous, executable);
    state.setState(KEY_SWAPPED, '');
    this.fail(currentVersion, 'rolled_back');
    log.error('update_rolled_back', { why: logId(why) });
    return 'rolled_back';
  }

  /** A heartbeat the BOS answered: a newly installed version is good, and its report goes. */
  confirmed(): void {
    const { state } = this.options;
    if (this.swapped() === undefined) return;
    state.setState(KEY_SWAPPED, '');
    state.setState(KEY_REPORT, '');
    state.setState(KEY_FAILED, '');
    this.options.log.info('update_confirmed');
  }
}

/** A trial run's proof that it started and the BOS answered its heartbeat. */
export function writeTrialMarker(path: string, version: string): void {
  writeFileSync(path, `${JSON.stringify({ version })}\n`, { mode: 0o600 });
}
