'use client';

import { unstable_rethrow } from 'next/navigation';
import type { FormState } from '../../actions/auth';
import { SITE_CLOSED } from '../../site-shut';

/** The state of a form whose answer never arrived; `FormNotice` says it in words. */
export const NO_ANSWER = 'no_answer';

/**
 * Waits for a sign-in form's answer. The actions answer a state and never throw, so a failed call
 * means that the answer never arrived: no signal, or a new version of the app under an open page.
 * The form then says so and keeps what was typed, in place of the error screen. The framework's
 * own signals, such as the redirect after signing in, pass on.
 */
export async function settleForm<S extends FormState>(
  call: () => Promise<S>,
): Promise<S | FormState> {
  try {
    return await call();
  } catch (error) {
    unstable_rethrow(error);
    const closed = error instanceof Error && error.message === SITE_CLOSED;
    return { error: closed ? 'site_closed_save' : NO_ANSWER };
  }
}
