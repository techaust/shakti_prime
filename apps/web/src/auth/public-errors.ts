import { ERROR_CODES } from '@shakti/contracts';
import en from '../../messages/en.json';
import { REASONS } from './errors';
import { SIGN_IN_REASONS } from './sign-in-reasons';

/** The sentences the public forms set themselves (`actions/auth.ts`) rather than from an error. */
export const AUTH_FORM_ERRORS = ['email_invalid', 'password_mismatch'] as const;

/** Why a step of setting the authenticator app up is refused on another person's page. */
const NOT_THEIR_PAGE = 'person_changed';

/**
 * The `errors.*` sentences a public page can show (WEB-1): every general one, every reason a
 * sign-in, password or code failure maps to (`REASONS`), the reasons the sign-in page explains
 * and the forms' own. The rest of the catalogue's errors belong to staff screens and stay off
 * the public pages; a key outside this list would read as the general sentence (`FormError`).
 */
export const PUBLIC_ERROR_KEYS: readonly string[] = [
  ...new Set<string>([
    ...ERROR_CODES,
    ...Object.values(REASONS).map((r) => r.reason),
    ...SIGN_IN_REASONS,
    ...AUTH_FORM_ERRORS,
    NOT_THEIR_PAGE,
  ]),
].filter((key) => key in en.errors);

/**
 * The sentences only one form can show: what is wrong with a new password or its link, and with a
 * code or the app that gives it. The other pages do not carry them (WEB-1).
 */
export const ONLY_FROM: Readonly<Record<string, readonly string[]>> = {
  setPassword: [
    'link_expired',
    'password_breached',
    'password_mismatch',
    'password_too_long',
    'password_too_short',
  ],
  twoFactor: [
    'authenticator_already_set',
    'authenticator_missing',
    'backup_code_incorrect',
    'code_attempts_exhausted',
    'code_incorrect',
    'code_session_expired',
    'password_incorrect',
    NOT_THEIR_PAGE,
  ],
};

/** The error sentences of the page whose form uses these groups of `auth`. */
export function publicErrorKeys(authGroups: readonly string[]): string[] {
  const elsewhere = Object.entries(ONLY_FROM).flatMap(([group, keys]) =>
    authGroups.includes(group) ? [] : keys,
  );
  return PUBLIC_ERROR_KEYS.filter((key) => !elsewhere.includes(key));
}
