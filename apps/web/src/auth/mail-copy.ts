import type { MailMessage } from '@shakti/domain';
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
