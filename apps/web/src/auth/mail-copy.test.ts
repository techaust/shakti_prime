import { describe, expect, it } from 'vitest';
import { accountChangeMail, twoFactorResetMail, type AccountChange } from './mail-copy';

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
