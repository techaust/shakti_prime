import { execFile, spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { expect } from '@playwright/test';
import { JOURNEY_SERVER_ENV } from '../setup/server-env';
import { linkMailedTo } from './mail';

/**
 * A second app beside the journeys' own, on a database with nothing in it but the seed and one
 * invited Executive: the first morning of a new group, which the shared database can never show
 * again. It is the same build, one port further, and goes with its journey.
 */
export interface OwnApp {
  address: string;
  /** The set-password link of its first Executive. */
  link: string;
  /** The set-password link mailed to somebody invited there, once it has gone out. */
  linkFor: (email: string) => Promise<string>;
  /** Runs one of the app's own scripts on its database, and answers what it printed. */
  script: (file: string, ...args: string[]) => Promise<string>;
  stop: () => Promise<void>;
}

const APP = resolve(import.meta.dirname, '../..');
const run = promisify(execFile);
const TSX = resolve(APP, 'node_modules/.bin/tsx');
/** Far from the ports of other worktrees, which go up one by one. */
const PORT_AWAY = 1000;

export async function ownApp(
  database: string,
  executive: string,
  journeysAddress: string,
): Promise<OwnApp> {
  const port = Number(new URL(journeysAddress).port || '3031') + PORT_AWAY;
  const address = `http://localhost:${String(port)}`;
  const made = await run(TSX, ['e2e/setup/empty-company.ts', database], {
    cwd: APP,
    maxBuffer: 64 * 1024 * 1024,
  });
  const addresses = JSON.parse(made.stdout.trim().split('\n').at(-1) ?? '') as Record<
    string,
    string
  >;
  const env = {
    ...process.env,
    ...JOURNEY_SERVER_ENV,
    ...addresses,
    BETTER_AUTH_URL: address,
  };
  const script = async (file: string, ...args: string[]) =>
    (await run(TSX, [file, ...args], { cwd: APP, env, maxBuffer: 64 * 1024 * 1024 })).stdout;
  // The first Executive is invited as the runbook says, by the script that prints the link.
  const link = linkMailedTo(
    await script('scripts/invite-executive.ts', '--email', executive, '--name', 'Kavita Rathore'),
    executive,
  );
  if (link === undefined) throw new Error('invite-executive printed no set-password link');
  const log = resolve(APP, `next-${database}.log`);
  const out = openSync(log, 'w');
  const server = spawn(resolve(APP, 'node_modules/.bin/next'), ['start', '-p', String(port)], {
    cwd: APP,
    env,
    stdio: ['ignore', out, out],
  });
  closeSync(out);
  const ended = new Promise<void>((done) =>
    server.once('exit', () => {
      done();
    }),
  );
  await expect
    .poll(
      () =>
        fetch(`${address}/api/v1/health`).then(
          (r) => r.ok,
          () => false,
        ),
      { message: `the app on ${address}, whose output is in ${log}`, timeout: 60_000 },
    )
    .toBe(true);
  return {
    address,
    link,
    linkFor: async (email) => {
      let mailed: string | undefined;
      await expect
        .poll(() => {
          mailed = linkMailedTo(readFileSync(log, 'utf8'), email);
          return mailed !== undefined;
        }, `a set-password link to ${email} in ${log}`)
        .toBe(true);
      return mailed ?? '';
    },
    script,
    stop: async () => {
      server.kill('SIGTERM');
      // It waits for a page still open in a browser, which nobody closes after a failed step.
      const late = setTimeout(() => server.kill('SIGKILL'), 5_000);
      await ended;
      clearTimeout(late);
    },
  };
}
