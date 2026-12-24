import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import {
  accountChangeMail,
  passwordLinkMail,
  signInAttemptsMail,
  twoFactorResetMail,
  type AccountChange,
} from './mail-copy';

describe('twoFactorResetMail', () => {
  it('greets the user by name, tells them what to do next and names no one else', () => {
    const mail = twoFactorResetMail({ email: 'meena@shakti.test', name: 'Meena' });
    expect(mail.to).toBe('meena@shakti.test');
    expect(mail.subject).toBe('Your Shakti Prime authenticator app was reset');
    expect(mail.text).toMatch(/^Hello Meena,\n\n/);
    expect(mail.text).toContain('Sign in again with your password');
    expect(mail.text).toContain("If you didn't ask for this, tell your manager today.");
    expect(mail.text).not.toMatch(/\{|\}/);
  });
});

describe('accountChangeMail (SR1-M2)', () => {
  const KINDS: readonly AccountChange[] = [
    'passwordChanged',
    'passwordReset',
    'authenticatorSetUp',
    'backupCodesNew',
    'authenticatorCodeReused',
  ];

  it('says what changed, when in India time, and what to do if it was not them', () => {
    // 21:40 UTC is 03:10 the next day in IST.
    const at = new Date('2026-11-29T21:40:00Z');
    for (const kind of KINDS) {
      const mail = accountChangeMail(kind, { email: 'meena@shakti.test', name: 'Meena' }, at);
      expect(mail.to).toBe('meena@shakti.test');
      expect(mail.text).toMatch(/^Hello Meena,\n\n/);
      expect(mail.text).toContain('on 30-11-2026 03:10 (India time)');
      expect(mail.text).toContain('tell your manager today');
      expect(mail.text).toContain('"Forgot your password?"');
      expect(mail.text).not.toMatch(/\{|\}|http/);
    }
    expect(
      KINDS.map(
        (kind) => accountChangeMail(kind, { email: 'a@shakti.test', name: 'A' }, at).subject,
      ),
    ).toEqual([
      'Your Shakti Prime password was changed',
      'A new Shakti Prime password was chosen',
      'An authenticator app was set up for Shakti Prime',
      'New Shakti Prime backup codes were made',
      'A Shakti Prime authenticator code was used twice',
    ]);
  });

  it('tells a person whose code was used twice what it may mean, with no code in it (ASVS 2.8.5)', () => {
    const at = new Date('2026-11-29T21:40:00Z');
    const mail = accountChangeMail(
      'authenticatorCodeReused',
      { email: 'm@shakti.test', name: 'M' },
      at,
    );
    expect(mail.text).toContain('used twice within two minutes');
    expect(mail.text).toContain('If you pressed the button twice, there is nothing to do.');
    expect(mail.text).toContain('someone may know your password');
    expect(mail.text).not.toMatch(/\d{6}/);
  });
});

describe('passwordLinkMail', () => {
  const link = {
    user: { email: 'meena@shakti.test', name: 'Meena' },
    url: 'https://bos.shakti.test/api/auth/reset-password/abc?callbackURL=%2Fset-password',
    site: 'https://bos.shakti.test',
  };

  it('says who invited the person, for which companies, how long the link works and what to do after', () => {
    const mail = passwordLinkMail(link, 'invited', {
      invitedBy: 'Asha\nVerma',
      companies: ['Shakti Supreme', 'Agro Solar Hub'],
    });
    expect(mail.subject).toBe('Asha Verma invited you to Shakti Prime');
    expect(mail.text).toContain('Asha Verma has invited you to Shakti Prime');
    expect(mail.text).toContain('the daily work of Shakti Supreme and Agro Solar Hub.');
    expect(mail.text).toContain('The link works for one day. If it has stopped working, open');
    expect(mail.text).toContain('sign in at https://bos.shakti.test with this email address');
    // The first address in the mail is the link itself.
    expect(/https?:\/\/\S+/.exec(mail.text)?.[0]).toBe(link.url);
    expect(mail.text).not.toMatch(/\{|\}|</);
  });

  it('says the same without an inviter when an invited person asks for the link again', () => {
    const mail = passwordLinkMail(link, 'invited');
    expect(mail.subject).toBe('Your Shakti Prime sign-in');
    expect(mail.text).toContain('If it has stopped working, open https://bos.shakti.test, choose');
    expect(mail.text).not.toContain('invited you');
  });

  it('keeps a new password to its own words', () => {
    const mail = passwordLinkMail(link, 'reset');
    expect(mail.subject).toBe('Choose a new Shakti Prime password');
    expect(mail.text).toContain('The link works for one hour');
  });
});

describe('signInAttemptsMail', () => {
  it('gives the time and the screen where a password is changed, by the names the screen shows', () => {
    const mail = signInAttemptsMail(
      { email: 'meena@shakti.test', name: 'Meena' },
      new Date('2026-11-29T21:40:00Z'),
    );
    expect(mail.text).toContain('the last on 30-11-2026 03:10 (India time)');
    expect(mail.text).toContain(`open "${en.shell.profileMenu}" at the top right`);
    expect(mail.text).toContain(`choose "${en.shell.changePassword}"`);
    expect(mail.text).not.toContain('home screen');
  });

  it('says that a sign-in may have to wait, to whoever made the tries and to whoever did not', () => {
    const mail = signInAttemptsMail(
      { email: 'meena@shakti.test', name: 'Meena' },
      new Date('2026-11-29T21:40:00Z'),
    );
    const parts = mail.text.split('\n\n');
    const wait = 'you may have to wait up to an hour before you can sign in';
    expect(parts.find((p) => p.includes('If it was you'))?.toLowerCase()).toContain(wait);
    expect(parts.find((p) => p.startsWith("If it wasn't"))).toContain(wait);
  });
});
