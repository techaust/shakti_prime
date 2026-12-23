import type { InvitationFacts, MailMessage } from '@shakti/domain';
import { createTranslator } from 'next-intl';
import en from '../../messages/en.json';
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

/** A set-password link's words: whom it goes to, the link, and the site's own address. */
interface PasswordLink {
  user: { email: string; name: string };
  url: string;
  site: string;
}

/** One line of a mail or its subject: a name typed over two lines stays on one. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * The mail with a set-password link. An invitation says who invited the person, for which
 * companies, how long the link works, how to get another and where to sign in after; a link an
 * invited person asked for again says the same without the inviter; anyone else asked for a new
 * password. The set-password link comes first in the text, the site's address after it.
 */
export function passwordLinkMail(
  link: PasswordLink,
  kind: 'invited' | 'reset',
  invitation?: InvitationFacts,
): MailMessage {
  const t = mailTranslator();
  const { user, url, site } = link;
  if (kind === 'reset') {
    return {
      to: user.email,
      subject: t('resetPassword.subject'),
      text: t('resetPassword.body', { name: user.name, url }),
    };
  }
  if (invitation?.invitedBy == null || invitation.companies.length === 0) {
    return {
      to: user.email,
      subject: t('setPassword.subject'),
      text: t('setPassword.body', { name: user.name, url, site }),
    };
  }
  const inviter = oneLine(invitation.invitedBy);
  return {
    to: user.email,
    subject: t('invitation.subject', { inviter }),
    text: t('invitation.body', {
      name: user.name,
      inviter,
      companies: new Intl.ListFormat('en-IN', { type: 'conjunction' }).format(
        invitation.companies.map(oneLine),
      ),
      url,
      site,
    }),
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
