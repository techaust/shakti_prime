import { describe, expect, it } from 'vitest';
import { consoleMailer, memoryMailer, recipientOnlyMailer, type MailMessage } from './mailer';

const message: MailMessage = {
  to: 'meena@shakti.test',
  fromName: 'Shakti Prime',
  subject: 'Choose your password',
  text: 'Open https://bos.shakti.test/one-time-link to choose it.',
  html: '<p>Open <a href="https://bos.shakti.test/one-time-link">this</a> to choose it.</p>',
};

describe('the mailers that only write to a log', () => {
  it('print the text alone on a developer’s machine, never the letter', async () => {
    const lines: string[] = [];
    await consoleMailer((line) => lines.push(line)).send(message);
    expect(lines).toEqual([
      `[mail] to: ${message.to}\n[mail] subject: ${message.subject}\n${message.text}`,
    ]);
  });

  it('print neither form, and so no link, on a hosted environment', async () => {
    const lines: string[] = [];
    await recipientOnlyMailer((line) => lines.push(line)).send(message);
    expect(lines).toEqual([
      `[mail] to: ${message.to}\n[mail] subject: ${message.subject}\n[mail] body withheld`,
    ]);
    expect(lines.join()).not.toMatch(/http|<p>/);
  });

  it('keep both forms in memory for a test to read', async () => {
    const mailer = memoryMailer();
    await mailer.send(message);
    expect(mailer.sent).toEqual([message]);
  });
});
