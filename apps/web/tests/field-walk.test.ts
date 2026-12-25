import { closeAuthDb } from '@shakti/db/auth';
import { closeOutboxDb } from '@shakti/db/outbox';
import { closeDb } from '@shakti/db/testing';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { walkOffice } from './support/walk-office';

// The field app itself against the real office: its own engine, drafts, claims, signature and
// uploader, on its own store on a file, with the app closed at the steps of a check-in, a signature
// and a claim. The app's side runs under the app's jest (`apps/field/src/walk`), which this starts:
// no app imports another. Every step, every trouble, every kind of work and the days in random
// order are played by hand, `bash tools/integration/field-walk.sh` (docs/09-testing.md §7).

const FIELD = join(import.meta.dirname, '../../field');
/** By hand: which of the walks, with their own settings in the environment. */
const WALK = process.env.WALK_FILE ?? 'steps';
const SMALL = {
  WALK_WORKS: 'check-in,signature,claim,a refused claim put right',
  WALK_TROUBLES: 'closedBefore',
  WALK_EVERY: '5',
};
const byHand = process.env.WALK_FILE !== undefined;
const LIMIT = byHand ? 3 * 60 * 60_000 : 600_000;

let office: Awaited<ReturnType<typeof walkOffice>>;
beforeAll(async () => {
  office = await walkOffice('01990000-0000-7000-8000-0000ee');
});
afterAll(async () => {
  await office.close();
  await closeOutboxDb();
  await closeAuthDb();
  await closeDb();
}, 120_000);

it(
  'has the phone’s work once and whole, wherever the app was closed',
  async () => {
    const { code, said } = await new Promise<{ code: number | null; said: string }>(
      (resolve, reject) => {
        const phone = spawn(
          process.execPath,
          [
            join(FIELD, 'node_modules/jest/bin/jest.js'),
            '--ci',
            '--forceExit',
            '--runInBand',
            '--testMatch',
            `<rootDir>/src/walk/${WALK}.walk.ts`,
          ],
          {
            cwd: FIELD,
            env: {
              ...process.env,
              ...(byHand ? {} : SMALL),
              NODE_ENV: 'test',
              WALK_PORT: String(office.port),
            },
            timeout: LIMIT,
          },
        );
        let said = '';
        for (const stream of [phone.stdout, phone.stderr]) {
          stream.on('data', (chunk: Buffer) => {
            said += chunk.toString();
            if (byHand) process.stdout.write(chunk);
          });
        }
        phone.on('error', reject);
        phone.on('close', (code) => {
          resolve({ code, said });
        });
      },
    );
    expect(code, said).toBe(0);
    expect(office.failures()).toEqual([]);
  },
  LIMIT + 10_000,
);
