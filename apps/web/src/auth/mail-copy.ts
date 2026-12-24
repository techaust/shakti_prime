import type { InvitationFacts, MailMessage } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';
import { firstName, letterForms, oneLine, type Letter } from '../mail/letter';
import { formatDateTime } from '../screens/format';

/** Catalogue lookup outside a request, for mail sent by the auth module. Mail is English (ADR 0014). */
export function mailTranslator() {
  return createTranslator({ locale: 'en', messages: en, namespace: 'mail' });
}

interface Person {
  email: string;
  name: string;
}

/** What each letter to a colleague shares: who writes, the greeting's name and the last line. */
function staffMail(
  user: Person,
  subject: string,
  letter: Omit<Letter, 'from' | 'foot'>,
  site?: string,
): MailMessage {
  const whole = { ...letter, from: en.app.name, foot: mailTranslator()('foot') };
  return {
    to: user.email,
    fromName: en.app.name,
    subject,
    ...letterForms(whole, subject, site),
  };
}

/**
 * The notice a person gets when an Executive resets their authenticator app, as it happens. It
 * names no Executive.
 */
export function twoFactorResetMail(user: Person, at = new Date()): MailMessage {
  const t = mailTranslator();
  return staffMail(user, t('twoFactorReset.subject'), {
    heading: t('twoFactorReset.heading', { name: firstName(user.name) }),
    message: [t('twoFactorReset.intro', { when: formatDateTime(at) })],
    more: [
      { when: t('twoFactorReset.next'), answer: t('twoFactorReset.nextHow') },
      { when: t('twoFactorReset.unexpected'), answer: t('twoFactorReset.unexpectedHow') },
    ],
  });
}

/**
 * The changes to a person's own sign-in details that are mailed to them (SR1-M2, ASVS 2.5.5), and
 * an authenticator code that verified and was then used again within its two minutes (ASVS 2.8.5).
 */
export type AccountChange =
  | 'passwordChanged'
  | 'passwordReset'
  | 'authenticatorSetUp'
  | 'backupCodesNew'
  | 'authenticatorCodeReused';

type Questions = NonNullable<Letter['more']>;

/** The two questions of a notice: it was the person themselves (nothing to do, or `ifYou`), or not. */
function ifYouOrNot(ifNot: string, ifYou = mailTranslator()('ifYou.how')): Questions {
  const t = mailTranslator();
  return [
    { when: t('ifYou.when'), answer: ifYou },
    { when: t('ifNotYou.when'), answer: ifNot },
  ];
}

/**
 * The notice a person gets after their own sign-in details change: what changed, when (in IST),
 * and what to do if it was not them. It carries no link, code or secret, so a copy read by someone
 * else opens nothing.
 */
export function accountChangeMail(kind: AccountChange, user: Person, at: Date): MailMessage {
  const t = mailTranslator();
  const forgot = en.auth.signIn.forgot;
  const nothing = t('ifYou.how');
  const more: Record<AccountChange, Questions> = {
    passwordChanged: ifYouOrNot(t('ifNotYou.how', { forgot })),
    passwordReset: ifYouOrNot(t('ifNotYou.how', { forgot })),
    authenticatorSetUp: ifYouOrNot(t('authenticatorSetUp.ifNotHow', { forgot })),
    backupCodesNew: ifYouOrNot(t('ifNotYou.how', { forgot })),
    authenticatorCodeReused: [
      { when: t('authenticatorCodeReused.twice'), answer: nothing },
      {
        when: t('authenticatorCodeReused.ifNot'),
        answer: t('authenticatorCodeReused.ifNotHow', { forgot }),
      },
    ],
  };
  return staffMail(user, t(`${kind}.subject`), {
    heading: t(`${kind}.heading`, { name: firstName(user.name) }),
    message: [t(`${kind}.intro`, { when: formatDateTime(at) })],
    more: more[kind],
  });
}

/** A set-password link: whom it goes to, the link, until when it works, and the site's own address. */
interface PasswordLink {
  user: Person;
  url: string;
  until: Date;
  site: string;
}

const listOf = new Intl.ListFormat('en-IN', { type: 'conjunction' });

/** The invited person's role: once when it is the same everywhere, else company by company. */
function roleLines(companies: InvitationFacts['companies']): (string | string[])[] {
  const t = mailTranslator();
  const roles = new Set(companies.map((c) => c.role));
  const [only] = roles;
  if (only !== undefined && roles.size === 1) {
    return [t('invitation.role', { role: en.roles[only], count: companies.length })];
  }
  return [
    t('invitation.roles'),
    companies.map((c) =>
      t('invitation.roleIn', { company: oneLine(c.name), role: en.roles[c.role] }),
    ),
  ];
}

/** What to do when a link has stopped working: ask for a new one, by the words the screens show. */
function stopped(site: string): { when: string; answer: string } {
  const t = mailTranslator();
  const { host } = new URL(site);
  return {
    when: t('invitation.stopped'),
    answer: t('invitation.stoppedHow', {
      site: host,
      signIn: en.app.staffSignIn,
      forgot: en.auth.signIn.forgot,
    }),
  };
}

/**
 * The letter with an invited person's set-password link: who invited them, to which companies and
 * as what, until when the link works, how to sign in later and what to do when it has stopped
 * working. A link they asked for again says the same without the inviter. It names each button by
 * the words the screen shows.
 */
function invitationMail(link: PasswordLink, facts?: InvitationFacts): MailMessage {
  const t = mailTranslator();
  const site = new URL(link.site).host;
  const inviter =
    facts?.invitedBy == null || facts.companies.length === 0 ? undefined : oneLine(facts.invitedBy);
  const subject =
    inviter === undefined ? t('setPassword.subject') : t('invitation.subject', { inviter });
  const letter = {
    heading: t('invitation.heading', { name: firstName(link.user.name) }),
    message:
      inviter === undefined || facts === undefined
        ? [t('setPassword.intro')]
        : [
            t('invitation.intro', {
              inviter,
              companies: listOf.format(facts.companies.map((c) => oneLine(c.name))),
            }),
            ...roleLines(facts.companies),
          ],
    action: {
      text: t('invitation.choose'),
      url: link.url,
      note: t('invitation.until', { until: formatDateTime(link.until) }),
    },
    more: [
      {
        when: t('invitation.later'),
        answer: t('invitation.laterHow', { site, signIn: en.app.staffSignIn }),
      },
      stopped(link.site),
      {
        when: t('invitation.unexpected'),
        answer:
          inviter === undefined
            ? t('setPassword.unexpectedHow')
            : t('invitation.unexpectedHow', { inviter }),
      },
    ],
  };
  return staffMail(link.user, subject, letter, link.site);
}

/** The letter with the link for a new password: when it was asked for, and until when it works. */
function resetMail(link: PasswordLink, askedAt: Date): MailMessage {
  const t = mailTranslator();
  const letter = {
    heading: t('resetPassword.heading', { name: firstName(link.user.name) }),
    message: [t('resetPassword.intro', { when: formatDateTime(askedAt) })],
    action: {
      text: t('resetPassword.choose'),
      url: link.url,
      note: t('resetPassword.until', { until: formatDateTime(link.until) }),
    },
    more: [
      stopped(link.site),
      { when: t('resetPassword.unexpected'), answer: t('resetPassword.unexpectedHow') },
    ],
  };
  return staffMail(link.user, t('resetPassword.subject'), letter, link.site);
}

/** The mail with a set-password link: an invited person's first, or a new password asked for. */
export function passwordLinkMail(
  link: PasswordLink,
  about:
    { kind: 'invited'; facts?: InvitationFacts | undefined } | { kind: 'reset'; askedAt: Date },
): MailMessage {
  return about.kind === 'invited'
    ? invitationMail(link, about.facts)
    : resetMail(link, about.askedAt);
}

/** The box of the person's own page where a password is changed. */
const CHANGE_PASSWORD_BOX = '/settings/profile#change-password';

/**
 * The notice after several wrong passwords: when the last was, and a button to the box where the
 * password is changed. It goes by the sign-in page, which brings the person back to the box (or
 * passes them on when they are signed in), since a browser never tells the site what follows a #.
 * Whoever reads it may be locked out or have forgotten the password, so it says what helps then too.
 */
export function signInAttemptsMail(user: Person, at: Date, site: string): MailMessage {
  const t = mailTranslator();
  const url = new URL('/sign-in', site);
  url.searchParams.set('returnTo', CHANGE_PASSWORD_BOX);
  const letter = {
    heading: t('signInAttempts.heading', { name: firstName(user.name) }),
    message: [t('signInAttempts.intro', { when: formatDateTime(at) })],
    action: {
      text: t('signInAttempts.changePassword'),
      url: url.href,
      note: t('signInAttempts.note', { forgot: en.auth.signIn.forgot }),
    },
    more: [
      ...ifYouOrNot(t('signInAttempts.ifNotHow'), t('signInAttempts.ifYouHow')),
      {
        when: t('signInAttempts.find'),
        answer: t('signInAttempts.findHow', {
          site: url.host,
          signIn: en.app.staffSignIn,
          change: en.shell.person.password,
        }),
      },
    ],
  };
  return staffMail(user, t('signInAttempts.subject'), letter, site);
}
