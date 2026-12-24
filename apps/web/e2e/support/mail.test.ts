import { consoleMailer } from '@shakti/domain';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SERVER_LOG } from '../setup/server-env';
import { linkMailedTo } from './mail';

const link = (token: string) => `http://localhost:3000/api/auth/reset-password/${token}`;

describe('the mail the journeys read from the server’s output', () => {
  it('is the last one to that person, as the console mailer prints it', async () => {
    let log = '';
    const mailer = consoleMailer((line) => {
      log += `${line}\n`;
    });
    const send = (to: string, token: string) =>
      mailer.send({
        to,
        fromName: 'Shakti Prime',
        subject: 'Choose your password',
        text: `Open ${link(token)}\nThank you.`,
      });
    await send('meena@shakti.test', 'first');
    await send('meena@shakti.test', 'second');
    await send('ravi@shakti.test', 'other');
    expect(linkMailedTo(log, 'meena@shakti.test')).toBe(link('second'));
    expect(linkMailedTo(log, 'eena@shakti.test')).toBeUndefined();
  });

  it('is kept by every way the journeys’ server starts', () => {
    const root = resolve(import.meta.dirname, '../../../..');
    const read = (path: string) => readFileSync(resolve(root, path), 'utf8');
    for (const path of [
      '.github/workflows/ci.yml',
      'apps/web/playwright.config.ts',
      'apps/web/e2e/setup/snap-in-linux.ts',
    ]) {
      expect(read(path), path).toMatch(/next start -p \S+ > (?:next\.log|\$\{SERVER_LOG\}) 2>&1/);
    }
    expect(SERVER_LOG).toBe('next.log');
  });
});
