'use server';

import {
  EmailSchema,
  EntityIdSchema,
  PASSWORD_MIN_LENGTH,
  PasswordSchema,
} from '@shakti/contracts';
import { assertDrawnFor } from '@shakti/domain';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';
import { toDataURL } from 'qrcode';
import { auth } from '../auth/auth';
import { normaliseBackupCode } from '../auth/backup-codes';
import { requestResetInBackground } from '../auth/create-auth';
import { putInView } from '../auth/company-in-view';
import { ACTIVE_ENTITY_COOKIE, currentSession, forgetPrincipal } from '../auth/current-principal';
import { defaultAuthDeps } from '../auth/deps';
import { errorKey, toDomainError } from '../auth/errors';
import { reportUnexpected } from '../log';
import { finishEnrolment } from '../auth/session-principal';
import { TURNSTILE_HEADER } from '../auth/turnstile';
import { DRAWN_FOR_FIELD } from '../opened-for-said';
import { safeReturnAddress } from '../session-gate';

/**
 * State of a form action: a catalogue key under `errors`, or nothing when it succeeded. An
 * unexpected failure also carries the reference the person reads to support (docs/08-design-system.md §11).
 */
export interface FormState {
  error?: string;
  reference?: string;
  /** The one field the error is about, when there is one; otherwise the whole form (AUDIT L15). */
  field?: string;
}

export interface SetPasswordState extends FormState {
  done?: boolean;
  /** The address as typed, put back in the field after any refusal. */
  email?: string;
}

export interface TwoFactorState extends FormState {
  /** After the password step: what the set-up shows, never written to a log or an address. */
  qrDataUrl?: string;
  /** The link a phone hands to its own authenticator app; the square holds the same one. */
  appLink?: string;
  /** The key inside that link, for typing by hand. */
  manualKey?: string;
  backupCodes?: string[];
}

const field = (formData: FormData, name: string): string => {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
};

/**
 * Refuses a form of a page that was drawn for another person than the one now signed in
 * (`DRAWN_FOR_FIELD`), before a password of the first is tried for the second, their authenticator
 * app is set up or a cookie is set.
 */
function assertOwnForm(userId: string, formData: FormData): void {
  assertDrawnFor({ id: userId }, field(formData, DRAWN_FOR_FIELD));
}

/** Which field of a password form a reason is about. */
const PASSWORD_REASONS = new Set(['password_too_short', 'password_too_long', 'password_breached']);

/**
 * The form state for a failure; an unexpected one is logged with a reference (AUDIT M35).
 * `fields` names the field each reason concerns, so only that field is marked (AUDIT L15).
 */
function failure(
  action: string,
  e: unknown,
  fields: Readonly<Record<string, string>> = {},
): FormState {
  const domain = toDomainError(e);
  const error = errorKey(domain);
  const field = fields[error];
  const named = field === undefined ? {} : { field };
  if (domain.code !== 'internal' && domain.code !== 'integration_unavailable') {
    return { error, ...named };
  }
  return { error, reference: reportUnexpected('auth.action_failed', e, { action }) };
}

/** The reasons a new password is refused, each on the field that holds it. */
function passwordFields(newField: string): Record<string, string> {
  return Object.fromEntries([...PASSWORD_REASONS].map((reason) => [reason, newField]));
}

async function requestHeaders(turnstileToken?: string): Promise<Headers> {
  const h = new Headers(await headers());
  if (turnstileToken !== undefined) h.set(TURNSTILE_HEADER, turnstileToken);
  return h;
}

/** The BOS screen a sign-in form returns to (`returnTo`), or home; never another site. */
function returnPath(formData: FormData): string {
  return safeReturnAddress(field(formData, 'returnTo') || undefined);
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  let twoFactor = false;
  try {
    const result = await auth.api.signInEmail({
      body: { email: field(formData, 'email'), password: field(formData, 'password') },
      headers: await requestHeaders(field(formData, 'cf-turnstile-response')),
    });
    twoFactor = 'twoFactorRedirect' in result && result.twoFactorRedirect === true;
  } catch (e) {
    return failure('signIn', e);
  }
  // A company chosen by whoever used this browser before does not narrow this person (AUDIT L10).
  (await cookies()).delete(ACTIVE_ENTITY_COOKIE);
  // Back to the screen the person was on when their sign-in ended (WEB-7), after the code if any.
  // One with a screen to return to goes by way of the code page, which knows whether their role
  // still has to set up its second check and passes everyone else straight on.
  const back = returnPath(formData);
  if (!twoFactor && back === '/home') redirect(back);
  redirect(
    back === '/home' ? '/two-factor' : `/two-factor?${new URLSearchParams({ returnTo: back })}`,
  );
}

export async function signOut(): Promise<void> {
  try {
    await auth.api.signOut({ headers: await headers() });
  } catch {
    // an already-ended session signs out all the same
  }
  (await cookies()).delete(ACTIVE_ENTITY_COOKIE);
  redirect('/sign-in');
}

/**
 * "Forgot your password?" (AUDIT M26): sends a set-password link when the email belongs to a
 * staff account. The answer is the same either way, so the screen does not reveal who has one.
 * The wait is the same too: the answer waits only for the per-address cap and the bot check,
 * which refuse before anything reads the account; finding the account, storing the link and the
 * mail run after the answer, and a failure there is logged, never shown. An address that is not
 * one at all is refused on its field first, which says nothing about any account.
 */
export async function requestNewPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const raw = field(formData, 'email');
  const email = EmailSchema.safeParse(raw);
  // Put back in the field after a refusal; an email address is at most 254 characters.
  const typed = raw.slice(0, 254);
  if (!email.success) return { error: 'email_invalid', field: 'email', email: typed };
  try {
    const headers = await requestHeaders(field(formData, 'cf-turnstile-response'));
    await requestResetInBackground(
      (task) => {
        after(task);
      },
      () =>
        auth.api.requestPasswordReset({
          body: { email: email.data, redirectTo: '/set-password' },
          headers,
        }),
    );
  } catch (e) {
    // Whatever refused it (the bot check, the per-address cap, a failure of ours), the address
    // stays in the field.
    return { ...failure('requestNewPassword', e), email: typed };
  }
  return { done: true };
}

export async function setPassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const password = field(formData, 'password');
  if (password !== field(formData, 'confirm')) {
    return { error: 'password_mismatch', field: 'confirm' };
  }
  if (!PasswordSchema.safeParse(password).success) {
    return {
      error: password.length < PASSWORD_MIN_LENGTH ? 'password_too_short' : 'password_too_long',
      field: 'password',
    };
  }
  try {
    await auth.api.resetPassword({
      body: { newPassword: password, token: field(formData, 'token') },
      headers: await headers(),
    });
  } catch (e) {
    return failure('setPassword', e, passwordFields('password'));
  }
  return { done: true };
}

export async function beginTwoFactor(
  _prev: TwoFactorState,
  formData: FormData,
): Promise<TwoFactorState> {
  try {
    const session = await currentSession();
    if (session !== undefined) assertOwnForm(session.session.userId, formData);
    const result = await auth.api.enableTwoFactor({
      body: { password: field(formData, 'password'), method: 'totp' },
      headers: await headers(),
    });
    if (result.method !== 'totp') return { error: 'authenticator_missing' };
    const uri = new URL(result.totpURI);
    return {
      // Twice the size it is shown at, so its edges stay sharp.
      qrDataUrl: await toDataURL(result.totpURI, { margin: 1, width: 352 }),
      appLink: result.totpURI,
      manualKey: uri.searchParams.get('secret') ?? '',
      backupCodes: result.backupCodes,
    };
  } catch (e) {
    return failure('beginTwoFactor', e);
  }
}

export async function verifyTwoFactor(_prev: FormState, formData: FormData): Promise<FormState> {
  // Everything that can fail sits inside the try: a thrown error would reach the screen masked in
  // production. Only `redirect` stays outside, because it works by throwing.
  try {
    const before = await currentSession();
    // With somebody signed in this is the last step of setting the app up, and only its own page may
    // take it. A code asked for at sign-in finds nobody signed in yet.
    if (before !== undefined) assertOwnForm(before.session.userId, formData);
    const result = await auth.api.verifyTOTP({
      body: { code: field(formData, 'code').replaceAll(/\s+/g, '') },
      headers: await headers(),
      returnHeaders: true,
    });
    await finishEnrolment(before, result.headers, defaultAuthDeps().keyValue);
  } catch (e) {
    return failure('verifyTwoFactor', e);
  }
  redirect(returnPath(formData));
}

/** Sign-in with one of the backup codes kept at enrolment, when the phone is not at hand. */
export async function verifyBackupCode(_prev: FormState, formData: FormData): Promise<FormState> {
  try {
    await auth.api.verifyBackupCode({
      body: { code: normaliseBackupCode(field(formData, 'code')) },
      headers: await headers(),
    });
  } catch (e) {
    return failure('verifyBackupCode', e);
  }
  redirect(returnPath(formData));
}

export async function changePassword(
  _prev: SetPasswordState,
  formData: FormData,
): Promise<SetPasswordState> {
  const next = field(formData, 'newPassword');
  if (next !== field(formData, 'confirm')) return { error: 'password_mismatch', field: 'confirm' };
  if (!PasswordSchema.safeParse(next).success) {
    return {
      error: next.length < PASSWORD_MIN_LENGTH ? 'password_too_short' : 'password_too_long',
      field: 'newPassword',
    };
  }
  try {
    const session = await currentSession();
    if (!session || session.blocked !== undefined) return { error: 'unauthorized' };
    assertOwnForm(session.session.userId, formData);
    await auth.api.changePassword({
      body: {
        currentPassword: field(formData, 'currentPassword'),
        newPassword: next,
        revokeOtherSessions: true,
      },
      headers: await headers(),
    });
    await forgetPrincipal(session.session.userId);
  } catch (e) {
    return failure('changePassword', e, {
      ...passwordFields('newPassword'),
      password_incorrect: 'currentPassword',
    });
  }
  return { done: true };
}

/**
 * The entity switcher: an entity the user holds a role in, or "All companies". The top bar sends
 * the screen it was on as `returnTo`, with the filters that still make sense
 * (`addressAfterSwitch()`), so the person stays where they were; only a BOS screen on
 * this site is accepted, anything else lands on Home. A failure is answered as a form state, which
 * the switcher shows as a toast, rather than thrown to a masked error screen.
 */
export async function switchEntity(formData: FormData): Promise<FormState> {
  let signedIn: boolean;
  try {
    const session = await currentSession();
    signedIn = session !== undefined;
    if (session) {
      assertOwnForm(session.session.userId, formData);
      const raw = field(formData, 'entityId');
      const parsed = EntityIdSchema.safeParse(Number(raw));
      await putInView(session.access, raw === '' || !parsed.success ? undefined : parsed.data);
    }
  } catch (e) {
    return failure('switchEntity', e);
  }
  if (!signedIn) redirect('/sign-in');
  redirect(returnPath(formData));
}
