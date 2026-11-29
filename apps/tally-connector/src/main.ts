import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { isSea } from 'node:sea';
import { ConfigError, environmentFromProcess, readConfig } from './config';
import { createFileLog, errorKind, logId } from './log';
import { MESSAGES } from './messages';
import { RELEASE_PUBLIC_KEYS } from './release-key';
import { runService } from './service';
import { CONNECTOR_VERSION, SETTINGS } from './settings';
import { runSetup, type Prompter } from './setup';
import { TRIAL_ENV } from './updater';

/**
 * The connector's entry point, packaged as one Windows executable and run by WinSW as a service
 * (`run`). `setup` is run once by the owner, under the service's account; `version` prints the
 * version. The folder holding the settings, the outbox and the logs is `TALLY_CONNECTOR_HOME`, by
 * default `%ProgramData%\ShaktiTallyConnector` on Windows.
 */

const DEFAULT_TALLY_URL = 'http://localhost:9000';

function home(): string {
  const chosen = process.env.TALLY_CONNECTOR_HOME;
  if (chosen !== undefined && chosen !== '') return chosen;
  if (process.platform === 'win32') {
    return join(process.env.ProgramData ?? 'C:\\ProgramData', 'ShaktiTallyConnector');
  }
  return join(homedir(), '.shakti-tally-connector');
}

function tallyUrl(): string {
  const value = process.env.TALLY_URL ?? DEFAULT_TALLY_URL;
  const url = new URL(value);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('TALLY_URL');
  return url.href;
}

function paths() {
  const dir = home();
  mkdirSync(dir, { recursive: true });
  return {
    config: join(dir, 'connector.settings'),
    outbox: join(dir, 'outbox.sqlite'),
    logs: join(dir, 'logs'),
  };
}

/** Questions on the terminal; the key's answer is read with the echo off. */
function terminalPrompter(): Prompter {
  return {
    async ask(question) {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    },
    askHidden(question) {
      const stdin = process.stdin;
      process.stdout.write(question);
      if (!stdin.isTTY) {
        const rl = createInterface({ input: stdin, terminal: false });
        return new Promise((resolve) => {
          rl.once('line', (line) => {
            rl.close();
            resolve(line);
          });
        });
      }
      return new Promise((resolve) => {
        let value = '';
        stdin.setRawMode(true);
        stdin.setEncoding('utf8');
        stdin.resume();
        const onData = (chunk: string) => {
          for (const ch of chunk) {
            if (ch === '\r' || ch === '\n') {
              stdin.off('data', onData);
              stdin.setRawMode(false);
              stdin.pause();
              process.stdout.write('\n');
              resolve(value);
              return;
            }
            if (ch === '\u0003') {
              stdin.setRawMode(false);
              process.stdout.write('\n');
              process.exit(130);
            }
            if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
            else value += ch;
          }
        };
        stdin.on('data', onData);
      });
    },
    say(text) {
      process.stdout.write(`${text}\n`);
    },
  };
}

/**
 * The service: ends with 0 when stopped, or with `RESTART_EXIT_CODE` when a new version, or the last
 * good one, is to start, which WinSW's `onfailure` does (TC4).
 */
async function run(): Promise<number> {
  const where = paths();
  const env = environmentFromProcess();
  const log = createFileLog({ dir: where.logs, keepDays: SETTINGS.logKeepDays, echo: env.dev });
  let config;
  try {
    config = await readConfig(where.config, env);
  } catch (error) {
    if (error instanceof ConfigError) {
      log.error('settings_refused', { problem: logId(error.problem) });
      process.stderr.write(`${MESSAGES.problems[error.problem]}\n`);
      return 1;
    }
    throw error;
  }
  const stopped = new Promise<void>((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
  const trial = process.env[TRIAL_ENV];
  return runService({
    config,
    outboxPath: where.outbox,
    tallyUrl: tallyUrl(),
    log,
    settings: SETTINGS,
    // Only the packaged executable replaces itself; `node main.ts` on a developer's machine never.
    executable: isSea() ? process.execPath : undefined,
    trialMarker: trial === undefined || trial === '' ? undefined : trial,
    publicKeys: RELEASE_PUBLIC_KEYS,
    stopped,
  });
}

export async function main(argv: readonly string[]): Promise<number> {
  const command = argv[0];
  if (command === 'version') {
    process.stdout.write(`${CONNECTOR_VERSION}\n`);
    return 0;
  }
  if (command === 'run') return run();
  if (command === 'setup') {
    const where = paths();
    return runSetup({
      prompter: terminalPrompter(),
      configPath: where.config,
      env: environmentFromProcess(),
      tallyUrl: tallyUrl(),
      log: createFileLog({ dir: where.logs, keepDays: SETTINGS.logKeepDays }),
    });
  }
  process.stderr.write(`${MESSAGES.usage}\n`);
  return 2;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`The connector stopped on an unexpected error (${errorKind(error)}).\n`);
    process.exitCode = 1;
  },
);
