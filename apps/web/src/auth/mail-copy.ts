import type { InvitationFacts, MailMessage } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';
import { firstName, letterForms, oneLine } from '../mail/letter';
import { formatDateTime } from '../screens/format';

/** Catalogue lookup outside a request, for mail sent by the auth module. Mail is English (ADR 0014). */
export function mailTranslator() {
  return createTranslator({ locale: 'en', messages: en, namespace: 'mail' });
}

/** The notice a user gets when an Executive resets their authenticator app. It names no Executive. */
export function twoFactorResetMail(user: { email: string; name: string }): MailMessage {
  const t = mailTranslator();
  return {
    to: user.email,
    subject: t('twoFactorReset.subject'),
    text: t('twoFactorReset.body', { name: user.name }),
  };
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

/**
 * The notice a person gets after their own sign-in details change: what changed, when (in IST),
 * and what to do if it was not them. It carries no link, code or secret, so a copy read by someone
 * else opens nothing.
 */
export function accountChangeMail(
  kind: AccountChange,
  user: { email: string; name: string },
  at: Date,
): MailMessage {
  const t = mailTranslator();
  return {
    to: user.email,
    subject: t(`${kind}.subject`),
    text: t(`${kind}.body`, { name: user.name, when: formatDateTime(at) }),
  };
}

/** A set-password link: whom it goes to, the link, until when it works, and the site's own address. */
interface PasswordLink {
  user: { email: string; name: string };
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

/**
 * The letter with an invited person's set-password link: who invited them, to which companies and
 * as what, until when the link works, how to sign in later and what to do when it has stopped
 * working. A link they asked for again says the same without the inviter. It names each button by
 * the words the screen shows.
 */
function invitationMail(link: PasswordLink, facts?: InvitationFacts): MailMessage {
  const t = mailTranslator();
  const site = new URL(link.site).host;
  const signIn = en.app.staffSignIn;
  const inviter =
    facts?.invitedBy == null || facts.companies.length === 0 ? undefined : oneLine(facts.invitedBy);
  const subject =
    inviter === undefined ? t('setPassword.subject') : t('invitation.subject', { inviter });
  return {
    to: link.user.email,
    subject,
    ...letterForms(
      {
        from: en.app.name,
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
          { when: t('invitation.later'), answer: t('invitation.laterHow', { site, signIn }) },
          {
            when: t('invitation.stopped'),
            answer: t('invitation.stoppedHow', {
              site,
              signIn,
              forgot: en.auth.signIn.forgot,
            }),
          },
          {
            when: t('invitation.unexpected'),
            answer:
              inviter === undefined
                ? t('setPassword.unexpectedHow')
                : t('invitation.unexpectedHow', { inviter }),
          },
        ],
        foot: t('foot'),
      },
      subject,
      link.site,
    ),
  };
}

/** The mail with a set-password link: an invited person's first, or a new password asked for. */
export function passwordLinkMail(
  link: PasswordLink,
  kind: 'invited' | 'reset',
  invitation?: InvitationFacts,
): MailMessage {
  if (kind === 'invited') return invitationMail(link, invitation);
  const t = mailTranslator();
  return {
    to: link.user.email,
    subject: t('resetPassword.subject'),
    text: t('resetPassword.body', { name: link.user.name, url: link.url }),
  };
}

/** The notice after several wrong passwords: when the last was, and where to change the password. */
export function signInAttemptsMail(user: { email: string; name: string }, at: Date): MailMessage {
  const t = mailTranslator();
  return {
    to: user.email,
    subject: t('signInAttempts.subject'),
    text: t('signInAttempts.body', { name: user.name, when: formatDateTime(at) }),
  };
}
