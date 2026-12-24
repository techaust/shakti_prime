import { lockoutDelaySeconds, SIGN_IN_ACCOUNT_CAP, type InvitationFacts } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { safeReturnPath } from '../session-gate';
import { expectSameLetter } from '../../tests/support/letter';
import {
  accountChangeMail,
  passwordLinkMail,
  signInAttemptsMail,
  twoFactorResetMail,
  type AccountChange,
} from './mail-copy';

const FOOT =
  'Sent by Shakti Prime, the system of the Shakti group. Nobody reads replies to this address.';
const FORGOT = `"${en.auth.signIn.forgot}" on the sign-in page`;
const meena = { email: 'meena@shakti.test', name: 'Meena Kumari' };
// 21:40 UTC is 03:10 the next day in India.
const at = new Date('2026-11-29T21:40:00Z');

describe('twoFactorResetMail', () => {
  it('says what was reset and when, what to do now, and names no one else', () => {
    const mail = twoFactorResetMail(meena, at);
    expect(mail.to).toBe('meena@shakti.test');
    expect(mail.fromName).toBe('Shakti Prime');
    expect(mail.subject).toBe('Your Shakti Prime authenticator app was reset');
    expect(mail.text).toBe(`Shakti Prime

Meena, your authenticator app was reset

An Executive reset the authenticator app of your Shakti Prime account on 30-11-2026 03:10 (India time). You have been signed out everywhere, and the earlier codes no longer work.

What to do now
Sign in again with your password. Set up the authenticator app on your phone when Shakti Prime asks you to.

If you did not ask for this
Tell your manager today.

${FOOT}`);
    expectSameLetter(mail);
  });
});

describe('accountChangeMail (SR1-M2)', () => {
  const YOU = 'If it was you\nThere is nothing to do.';
  const NOT_YOU = `If it was not you\nTell your manager today, and choose a new password with ${FORGOT}.`;
  const NOTICES: Record<AccountChange, { subject: string; heading: string; says: string[] }> = {
    passwordChanged: {
      subject: 'Your Shakti Prime password was changed',
      heading: 'Meena, your password was changed',
      says: [
        'was changed on 30-11-2026 03:10 (India time) by someone who was signed in',
        YOU,
        NOT_YOU,
      ],
    },
    passwordReset: {
      subject: 'A new Shakti Prime password was chosen from a link',
      heading: 'Meena, a new password was chosen from a link',
      says: [
        'on 30-11-2026 03:10 (India time), with a link sent to this email address',
        YOU,
        NOT_YOU,
      ],
    },
    authenticatorSetUp: {
      subject: 'An authenticator app was set up for Shakti Prime',
      heading: 'Meena, an authenticator app was set up',
      says: [
        'on 30-11-2026 03:10 (India time), with new backup codes',
        YOU,
        `so an Executive can reset the app. Then choose a new password with ${FORGOT}.`,
      ],
    },
    backupCodesNew: {
      subject: 'New Shakti Prime backup codes were made',
      heading: 'Meena, new backup codes were made',
      says: ['on 30-11-2026 03:10 (India time). The earlier codes no longer work.', YOU, NOT_YOU],
    },
    authenticatorCodeReused: {
      subject: 'A Shakti Prime authenticator code was used twice',
      heading: 'Meena, an authenticator code was used twice',
      says: [
        'used twice within two minutes',
        'The second time was on 30-11-2026 03:10 (India time), and it was refused.',
        'If you pressed the button twice\nThere is nothing to do.',
        `If you did not\nSomeone may know your password. Choose a new one with ${FORGOT}, and tell your manager today.`,
      ],
    },
  };
  const KINDS = Object.keys(NOTICES) as AccountChange[];

  it.each(KINDS)('says what changed, when in India time, and what to do: %s', (kind) => {
    const { subject, heading, says } = NOTICES[kind];
    const mail = accountChangeMail(kind, meena, at);
    expect(mail.to).toBe('meena@shakti.test');
    expect(mail.fromName).toBe('Shakti Prime');
    expect(mail.subject).toBe(subject);
    expect(mail.text.startsWith(`Shakti Prime\n\n${heading}\n\n`)).toBe(true);
    for (const words of says) expect(mail.text).toContain(words);
    expect(mail.text).toContain('ell your manager today');
    expect(mail.text.endsWith(`\n\n${FOOT}`)).toBe(true);
    // No link, code or secret, and no word left open (ASVS 2.5.5, 2.8.5).
    expect(mail.text).not.toMatch(/\{|\}|http|\d{6}/);
    expectSameLetter(mail);
  });

  it('tells the five apart by the subject and by the heading', () => {
    const mails = KINDS.map((kind) => accountChangeMail(kind, meena, at));
    expect(new Set(mails.map((m) => m.subject)).size).toBe(KINDS.length);
    expect(new Set(mails.map((m) => m.text.split('\n')[2])).size).toBe(KINDS.length);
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
    const mail = passwordLinkMail(link, { kind: 'invited', facts });
    expect(mail.fromName).toBe('Shakti Prime');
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
    const mail = passwordLinkMail(link, {
      kind: 'invited',
      facts: {
        invitedBy: 'Asha Verma',
        companies: [
          { name: 'Shakti Supreme', role: 'tele_caller_lc' },
          { name: 'Shakti Motor Pumps', role: 'store_manager' },
          { name: 'Agro Solar Hub', role: 'tele_caller_lc' },
          { name: 'RCREF', role: 'hr_admin' },
        ],
      },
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
      passwordLinkMail(link, {
        kind: 'invited',
        facts: { invitedBy: 'Asha Verma', companies: [one] },
      }).text,
    ).toContain('Your role is Accounts.');
  });

  it('says the same without an inviter when an invited person asks for the link again', () => {
    const mail = passwordLinkMail(link, { kind: 'invited' });
    expect(mail.fromName).toBe('Shakti Prime');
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
    const mail = passwordLinkMail(link, { kind: 'invited', facts: given });
    expectSameLetter(mail, link.url);
  });

  it('keeps a name with markup in it as text', () => {
    const mail = passwordLinkMail(
      { ...link, user: { ...link.user, name: '<b>Meena</b>' } },
      {
        kind: 'invited',
        facts: { ...facts, invitedBy: '<a href="https://elsewhere.example">Asha</a>' },
      },
    );
    expect(mail.html).toContain('&lt;b&gt;Meena&lt;/b&gt;, your sign-in is ready');
    expect(mail.html?.match(/<a\s/g)).toHaveLength(1);
    expect(mail.html).not.toContain('href="https://elsewhere');
  });

  it('says when a new password was asked for, until when the link works, and what to do if it was not them', () => {
    const askedAt = new Date('2026-12-24T04:50:00Z');
    const mail = passwordLinkMail(link, { kind: 'reset', askedAt });
    expect(mail.fromName).toBe('Shakti Prime');
    expect(mail.subject).toBe('Choose a new Shakti Prime password');
    expect(mail.text).toBe(`Shakti Prime

Meena, choose a new password

Someone asked for a new password for your Shakti Prime account on 24-12-2026 10:20 (India time).

Choose a new password:
${link.url}
This works once, for one hour: until 24-12-2026 11:20 (India time). Only the newest link works.

If the link has stopped working
Open bos.shakti.test, press "${en.app.staffSignIn}", then "${en.auth.signIn.forgot}", and type this email address. A new link comes to you.

If you did not ask for this
You can ignore this email. Your password stays as it is.

${FOOT}`);
    expectSameLetter(mail, link.url);
  });
});

describe('signInAttemptsMail', () => {
  const site = 'https://bos.shakti.test';
  const button = `${site}/sign-in?returnTo=%2Fsettings%2Fprofile%23change-password`;

  it('gives the time of the last try, a button to the box for a new password, and what to do', () => {
    const mail = signInAttemptsMail(meena, at, site);
    expect(mail.fromName).toBe('Shakti Prime');
    expect(mail.subject).toBe('Someone typed a wrong password for your Shakti Prime account');
    expect(mail.text).toBe(`Shakti Prime

Meena, was this you?

A wrong password was typed several times for your Shakti Prime account. The last time was on 30-11-2026 03:10 (India time). It may have been you.

Change my password:
${button}
Once you are signed in, this opens the page where you change it. If you cannot sign in, press "${en.auth.signIn.forgot}" on the sign-in page and type this email address.

If it was you
If you know your password, you can keep it. If you are asked to wait when you sign in, try again in an hour.

If it was not you
Change your password now, and tell your manager today. If the wrong passwords were typed at a place you use too, such as your office, you may have to wait up to an hour before you can sign in there, with the new password too. If very many were typed within an hour, you may have to wait as long wherever you sign in.

To find the box yourself
Open bos.shakti.test, press "${en.app.staffSignIn}" and sign in. Then press your name at the foot of the menu and choose "${en.shell.person.password}".

${FOOT}`);
    expectSameLetter(mail, button);
  });

  it('is true for a person who is locked out: no wait is longer than the hour it names', () => {
    const { text } = signInAttemptsMail(meena, at, site);
    // Said to whoever typed the passwords and to whoever did not: the lock holds both at one place,
    // and the account's cap everywhere.
    const [itWas, itWasNot] = text.split('If it was not you');
    expect(itWas).toContain('try again in an hour');
    expect(itWasNot).toContain('wait up to an hour before you can sign in there');
    expect(itWasNot).toContain('you may have to wait as long wherever you sign in');
    expect(lockoutDelaySeconds(1000)).toBeLessThanOrEqual(3600);
    expect(SIGN_IN_ACCOUNT_CAP.windowSeconds).toBeLessThanOrEqual(3600);
  });

  it('goes to the person’s own page through the sign-in, whatever path the site is given with', () => {
    const to = new URL(button);
    expect(safeReturnPath(to.searchParams.get('returnTo') ?? '')).toMatch(/^\/settings\/profile/);
    expect(signInAttemptsMail(meena, at, `${site}/api/auth`).text).toContain(`\n${button}\n`);
  });
});
