import { z } from 'zod';
import { SemverSchema } from '../../api/common';
import { PASSWORD_MAX_LENGTH } from '../../auth/enums';
import { IdSchema } from '../../ids';

/**
 * Settings › Profile, "Where you are signed in" (SR1-L1, ASVS 3.3.4): the signed-in person's own
 * live website sessions and field-app phones, each of which they may sign out after typing their
 * current password. Nothing here carries a token, a hash or a secret.
 */

/** One live website session of the caller. */
export const OwnSessionDto = z
  .object({
    id: IdSchema,
    /** The session this page was opened in; the profile's own Sign out ends it. */
    current: z.boolean(),
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
    createdAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime().nullable(),
  })
  .strict();
export type OwnSessionDto = z.infer<typeof OwnSessionDto>;

/** One phone of the caller still signed in to the field app. */
export const OwnPhoneDto = z
  .object({
    id: IdSchema,
    name: z.string().min(1).max(80).nullable(),
    platform: z.literal('android'),
    appVersion: SemverSchema,
    signedInAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime().nullable(),
  })
  .strict();
export type OwnPhoneDto = z.infer<typeof OwnPhoneDto>;

export const OwnSignInsDto = z
  .object({ sessions: z.array(OwnSessionDto), phones: z.array(OwnPhoneDto) })
  .strict();
export type OwnSignInsDto = z.infer<typeof OwnSignInsDto>;

/** `profile.session.end`: the caller ends one of their own website sessions. */
export const EndOwnSessionInput = z.object({ sessionId: IdSchema }).strict();
export type EndOwnSessionInput = z.infer<typeof EndOwnSessionInput>;

/** `profile.phone.sign_out`: the caller signs one of their own phones out of the field app. */
export const SignOutOwnPhoneInput = z.object({ id: IdSchema }).strict();
export type SignOutOwnPhoneInput = z.infer<typeof SignOutOwnPhoneInput>;

export const OwnSignInEndedDto = z.object({ id: IdSchema, revokedAt: z.iso.datetime() }).strict();
export type OwnSignInEndedDto = z.infer<typeof OwnSignInEndedDto>;

/**
 * What the sign-out form sends: the sign-in to end and the person's current password, which the
 * server action checks before it runs the command and never passes on or records.
 */
const CurrentPassword = z.string().min(1).max(PASSWORD_MAX_LENGTH);

export const EndOwnSessionRequest = EndOwnSessionInput.extend({
  currentPassword: CurrentPassword,
}).strict();
export type EndOwnSessionRequest = z.infer<typeof EndOwnSessionRequest>;

export const SignOutOwnPhoneRequest = SignOutOwnPhoneInput.extend({
  currentPassword: CurrentPassword,
}).strict();
export type SignOutOwnPhoneRequest = z.infer<typeof SignOutOwnPhoneRequest>;
