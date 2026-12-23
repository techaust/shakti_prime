import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect } from '@playwright/test';

/**
 * The mail the journeys' server sends. Off a hosted environment it goes to the console mailer,
 * which prints it (packages/domain/src/ports/mailer.ts), and whoever starts the server keeps its
 * output in this file: playwright.config.ts, `e2e:snap` and CI's journeys job.
 */
export const SERVER_LOG = 'next.log';
const LOG = resolve(import.meta.dirname, '../..', SERVER_LOG);

/** The set-password link in the last mail to this address, or undefined while none has gone. */
export function linkMailedTo(log: string, email: string): string | undefined {
  const at = log.lastIndexOf(`[mail] to: ${email}\n`);
  return at === -1 ? undefined : /https?:\/\/\S+reset-password\/\S+/.exec(log.slice(at))?.[0];
}

/** The set-password link the person was sent, waited for as the mail goes out. */
export async function setPasswordLinkFor(email: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      () => {
        link = existsSync(LOG) ? linkMailedTo(readFileSync(LOG, 'utf8'), email) : undefined;
        return link !== undefined;
      },
      {
        message: `a set-password link to ${email} in apps/web/${SERVER_LOG}, where the app writes its output`,
      },
    )
    .toBe(true);
  return link ?? '';
}
