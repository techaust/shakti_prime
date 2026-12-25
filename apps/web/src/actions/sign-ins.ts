'use server';

import {
  DomainError,
  EndOwnSessionRequest,
  SignOutOwnPhoneRequest,
  type OwnSignInEndedDto,
  type OwnSignInsDto,
} from '@shakti/contracts';
import {
  assertDrawnFor,
  endOwnSession as endOwnSessionCommand,
  executeCommand,
  executeQuery,
  listOwnSignIns as listOwnSignInsQuery,
  signOutOwnPhone as signOutOwnPhoneCommand,
} from '@shakti/domain';
import { headers } from 'next/headers';
import { auth } from '../auth/auth';
import { currentSession, forgetPrincipal } from '../auth/current-principal';
import { toDomainError } from '../auth/errors';
import { toResult, type ActionResult } from './result';
import { commandOptions, parseInput, requestMeta, signedIn } from './support';

/**
 * Settings › Profile, "Where you are signed in" (SR1-L1, ASVS 3.3.4): the caller's own website
 * sessions and phones, and signing one of them out after typing the current password. Each answers
 * an `ActionResult` instead of throwing, because Next.js masks thrown errors in production.
 */

/** The caller's live sign-ins, with the session this page runs in marked as this device. */
export async function listOwnSignIns(): Promise<ActionResult<OwnSignInsDto>> {
  return toResult('listOwnSignIns', async () => {
    const principal = await signedIn();
    const session = await currentSession();
    const { requestId } = await requestMeta();
    return executeQuery(
      principal,
      { requestId },
      (context) => listOwnSignInsQuery(context, session?.session.sessionId, new Date()),
      { name: 'listOwnSignIns' },
    );
  });
}

/**
 * Checks the caller's current password through the auth module, in-process. Better Auth's
 * `/verify-password` is capped at five tries a minute per address (`RATE_LIMIT_RULES`); a wrong
 * password answers `password_incorrect`. The password goes no further.
 */
async function confirmCurrentPassword(password: string): Promise<void> {
  try {
    await auth.api.verifyPassword({ body: { password }, headers: await headers() });
  } catch (e) {
    throw toDomainError(e);
  }
}

/** Ends one of the caller's own website sessions, after their current password. */
export async function endOwnSession(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<OwnSignInEndedDto>> {
  return toResult('endOwnSession', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    const options = commandOptions(meta, idempotencyKey);
    // Before the password: one of the first person's must not count as a wrong try of the second.
    assertDrawnFor(principal, options.drawnFor);
    const { currentPassword, ...input } = parseInput(EndOwnSessionRequest, rawInput);
    const session = await currentSession();
    // This device signs out with the profile menu's Sign out, which also clears its cookie.
    if (session?.session.sessionId === input.sessionId) {
      throw new DomainError('validation_failed', 'the current session', {
        reason: 'session_is_current',
      });
    }
    await confirmCurrentPassword(currentPassword);
    const ended = await executeCommand(
      principal,
      { requestId: meta.requestId },
      endOwnSessionCommand,
      input,
      options,
    );
    await forgetPrincipal(principal.id);
    return ended;
  });
}

/** Signs one of the caller's own phones out of the field app, after their current password. */
export async function signOutOwnPhone(
  rawInput: unknown,
  idempotencyKey?: unknown,
): Promise<ActionResult<OwnSignInEndedDto>> {
  return toResult('signOutOwnPhone', async () => {
    const principal = await signedIn();
    const meta = await requestMeta();
    const options = commandOptions(meta, idempotencyKey);
    assertDrawnFor(principal, options.drawnFor);
    const { currentPassword, ...input } = parseInput(SignOutOwnPhoneRequest, rawInput);
    await confirmCurrentPassword(currentPassword);
    return executeCommand(
      principal,
      { requestId: meta.requestId },
      signOutOwnPhoneCommand,
      input,
      options,
    );
  });
}
