import type { InvitationFacts } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { expectSameLetter } from '../../tests/support/letter';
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
    user: { email: 'meena@shakti.test', name: 'Meena Kumari' },
    url: 'https://bos.shakti.test/api/auth/reset-password/abc?callbackURL=%2Fset-password',
    // 05:50 UTC is 11:20 in India.
    until: new Date('2026-12-24T05:50:00Z'),
    site: 'https://bos.shakti.test',
  };
  const facts: InvitationFacts = {
    invitedBy: 'Asha\nVerma',
    companies: [
      { name: 'Shakti Supreme', role: 'accounts' },
      { name: 'Agro Solar Hub', role: 'accounts' },
    ],
  };

  it('says who invited the person, for which companies and as what, how long the link works and what to do after', () => {
    const mail = passwordLinkMail(link, 'invited', facts);
    expect(mail.subject).toBe('Asha Verma invited you to Shakti Prime');
    expect(mail.text).toBe(`Shakti Prime

Meena, your sign-in is ready

Asha Verma invited you to Shakti Prime, the system used for the daily work of Shakti Supreme and Agro Solar Hub.

Your role in each of them is Accounts.

Choose your password:
${link.url}
This works once, for one day: until 24-12-2026 11:20 (India time).

When you sign in later
Open bos.shakti.test, press "${en.app.staffSignIn}", and use this email address and the password you chose.

If the link has stopped working
Open bos.shakti.test, press "${en.app.staffSignIn}", then "${en.auth.signIn.forgot}", and type this email address. A new link comes to you.

If you did not expect this email
Ask Asha Verma. If you don't know them, you can ignore it.

Sent by Shakti Prime, the system of the Shakti group. Nobody reads replies to this address.`);
  });

  it('names the role company by company when it is not the same everywhere', () => {
    const mail = passwordLinkMail(link, 'invited', {
      invitedBy: 'Asha Verma',
      companies: [
        { name: 'Shakti Supreme', role: 'tele_caller_lc' },
        { name: 'Shakti Motor Pumps', role: 'store_manager' },
        { name: 'Agro Solar Hub', role: 'tele_caller_lc' },
        { name: 'RCREF', role: 'hr_admin' },
      ],
    });
    expect(mail.text).toContain(
      'the daily work of Shakti Supreme, Shakti Motor Pumps, Agro Solar Hub and RCREF.',
    );
    expect(mail.text).toContain(`Your role in each of them:

Shakti Supreme: Tele-Caller (Lead Calling)
Shakti Motor Pumps: Store Manager
Agro Solar Hub: Tele-Caller (Lead Calling)
RCREF: HR Admin
`);
    const [one] = facts.companies;
    if (one === undefined) throw new Error('a company');
    expect(
      passwordLinkMail(link, 'invited', { invitedBy: 'Asha Verma', companies: [one] }).text,
    ).toContain('Your role is Accounts.');
  });

  it('says the same without an inviter when an invited person asks for the link again', () => {
    const mail = passwordLinkMail(link, 'invited');
    expect(mail.subject).toBe('Your Shakti Prime sign-in');
    expect(mail.text).toContain('Meena, your sign-in is ready');
    expect(mail.text).toContain('This works once, for one day: until 24-12-2026 11:20');
    expect(mail.text).toContain('If the link has stopped working\nOpen bos.shakti.test');
    expect(mail.text).not.toMatch(/invited|role|Ask /);
  });

  it.each([
    ['an invitation', facts],
    ['an invitation without its inviter', undefined],
  ])('sets %s as a letter too, with the same words and the same one address', (_, given) => {
    const mail = passwordLinkMail(link, 'invited', given);
    expectSameLetter(mail, link.url);
  });

  it('keeps a name with markup in it as text', () => {
    const mail = passwordLinkMail(
      { ...link, user: { ...link.user, name: '<b>Meena</b>' } },
      'invited',
      { ...facts, invitedBy: '<a href="https://elsewhere.example">Asha</a>' },
    );
    expect(mail.html).toContain('&lt;b&gt;Meena&lt;/b&gt;, your sign-in is ready');
    expect(mail.html?.match(/<a\s/g)).toHaveLength(1);
    expect(mail.html).not.toContain('href="https://elsewhere');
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
});
