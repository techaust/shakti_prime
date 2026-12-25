import { z } from 'zod';
import { EmailSchema } from '../auth/enums';
import { EntityIdSchema } from '../ids';
import { StaffRoleKeySchema } from '../roles';
import {
  BaseClaims,
  BosJwtSchema,
  expiresWithin,
  SemverSchema,
  TOKEN_AUDIENCES,
  TOKEN_LIFETIMES,
} from './common';

/**
 * Field app sign-in (docs/06-api.md §2, §3.1; docs/03-roadmap-appendix/backend-weeks-3-5.md §2.4). The access
 * token is a 15-minute ES256 JWT; the refresh token is an opaque 256-bit value stored hashed,
 * bound to one device and rotated on every refresh.
 */

/** The device a token pair is bound to. `deviceId` is generated once per installation. */
export const MobileDevice = z
  .object({
    deviceId: z.uuid(),
    platform: z.literal('android'),
    model: z.string().trim().min(1).max(80).optional(),
    osVersion: z.string().trim().min(1).max(20).optional(),
    appVersion: SemverSchema,
    pushToken: z.string().min(1).max(4096).optional(),
  })
  .strict();
export type MobileDevice = z.infer<typeof MobileDevice>;

/** The refresh token as it travels: 256 random bits in base64url (43 characters). */
export const RefreshTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

const TotpCode = z.string().regex(/^\d{6}$/);
const BackupCode = z.string().regex(/^[A-Za-z0-9-]{8,20}$/);

/**
 * `POST /auth/mobile/token`. Executive, GM and Accounts send `totpCode` (or one `backupCode`);
 * without it the call answers `unauthorized` with reason `totp_required`, and the app asks for
 * the code and sends the same body again.
 */
export const MobileTokenRequest = z
  .object({
    email: EmailSchema,
    password: z.string().min(1).max(128),
    totpCode: TotpCode.optional(),
    backupCode: BackupCode.optional(),
    device: MobileDevice,
  })
  .strict()
  .refine((v) => v.totpCode === undefined || v.backupCode === undefined, {
    error: 'send an authenticator code or a backup code, not both',
    path: ['backupCode'],
  });
export type MobileTokenRequest = z.infer<typeof MobileTokenRequest>;

/** The token pair every sign-in and refresh answers with. */
export const MobileTokenResponse = z
  .object({
    tokenType: z.literal('Bearer'),
    accessToken: BosJwtSchema,
    accessTokenExpiresAt: z.iso.datetime(),
    refreshToken: RefreshTokenSchema,
    refreshTokenExpiresAt: z.iso.datetime(),
    userId: z.uuidv7(),
  })
  .strict();
export type MobileTokenResponse = z.infer<typeof MobileTokenResponse>;

/**
 * `POST /auth/mobile/refresh`. A refresh token presented a second time revokes its whole
 * family (reuse detection) and answers `unauthorized` with reason `refresh_reused`.
 */
export const MobileRefreshRequest = z
  .object({
    refreshToken: RefreshTokenSchema,
    deviceId: z.uuid(),
    appVersion: SemverSchema,
  })
  .strict();
export type MobileRefreshRequest = z.infer<typeof MobileRefreshRequest>;

/**
 * SR1-M1 `POST /auth/mobile/second-factor`: the authenticator code (or one backup code) given
 * again on a phone whose refresh answered `second_factor_due`, with the phone's live refresh token,
 * which the answer's new pair replaces.
 */
export const MobileSecondFactorRequest = z
  .object({
    refreshToken: RefreshTokenSchema,
    deviceId: z.uuid(),
    appVersion: SemverSchema,
    totpCode: TotpCode.optional(),
    backupCode: BackupCode.optional(),
  })
  .strict()
  .refine((v) => (v.totpCode === undefined) !== (v.backupCode === undefined), {
    error: 'send an authenticator code or a backup code',
    path: ['totpCode'],
  });
export type MobileSecondFactorRequest = z.infer<typeof MobileSecondFactorRequest>;

export const MobileRefreshResponse = MobileTokenResponse;
export type MobileRefreshResponse = MobileTokenResponse;

/**
 * `POST /auth/mobile/revoke`: signs this device out. With a bearer the body is empty, since the
 * bearer names the device. A phone with no access token to send (its refresh answered
 * `second_factor_due`) sends the refresh's own body and no bearer: its refresh token names it, and
 * no code is asked to sign out.
 */
export const MobileRevokeRequest = z.union([z.object({}).strict(), MobileRefreshRequest]);
export type MobileRevokeRequest = z.infer<typeof MobileRevokeRequest>;

export const MobileRevokeResponse = z
  .object({ revoked: z.literal(true), deviceId: z.uuid() })
  .strict();
export type MobileRevokeResponse = z.infer<typeof MobileRevokeResponse>;

/**
 * fu-phone-empty `POST /auth/mobile/check`: a phone with nobody signed in, or locked, asks whether
 * the office has ended its sign-in and whether it is to empty itself. The refresh's own body; a
 * phone that has emptied itself says so with what had not reached the office and went with it.
 *
 * It answers an app below the oldest version too, so that an old app on a lost phone still hears.
 * So once the app is released these two shapes never change: nothing is added, renamed or removed.
 */
export const MobileCheckRequest = z
  .object({
    refreshToken: RefreshTokenSchema,
    deviceId: z.uuid(),
    appVersion: SemverSchema,
    /** Both null from a phone that could not count them: that is not nothing. */
    emptied: z
      .object({
        changes: z.number().int().min(0).max(1_000_000).nullable(),
        photos: z.number().int().min(0).max(1_000_000).nullable(),
      })
      .strict()
      .refine(({ changes, photos }) => (changes === null) === (photos === null), {
        message: 'counted both or neither',
      })
      .optional(),
  })
  .strict();
export type MobileCheckRequest = z.infer<typeof MobileCheckRequest>;

export const MobileCheckResponse = z
  .object({
    /**
     * Whether the sign-in this token belongs to, now or before its last rotation, is signed out.
     * False says nothing: a token the office cannot place is left to the refresh.
     */
    ended: z.boolean(),
    /** Whether an order to empty this installation stands. */
    empty: z.boolean(),
  })
  .strict();
export type MobileCheckResponse = z.infer<typeof MobileCheckResponse>;

/**
 * F5 `POST /auth/mobile/push-token`: the phone's FCM token now, or null when it has none (alerts
 * declined, or no Firebase in the build). Firebase changes a token over time, so the app sends it
 * at each start when it changed and whenever Firebase gives a new one; the bearer names the phone.
 */
export const MobilePushTokenRequest = z
  .object({ pushToken: z.string().min(1).max(4096).nullable() })
  .strict();
export type MobilePushTokenRequest = z.infer<typeof MobilePushTokenRequest>;

/** Whether this phone now holds a token for alerts; the token itself is never sent back. */
export const MobilePushTokenResponse = z.object({ registered: z.boolean() }).strict();
export type MobilePushTokenResponse = z.infer<typeof MobilePushTokenResponse>;

/**
 * Claims of the mobile access token. `sid` names the device (`mobile_devices.device_id`), whose
 * row is read on every call, so a phone signed out is refused at its next one; `bos_role` and
 * `entity_ids` are informative only (the server resolves the person from their grants on every
 * call) and `bos_role` carries the BOS role, as in the Realtime token, so no BOS token ever puts
 * an application role in `role` (ADR 0003).
 */
export const MobileAccessClaims = BaseClaims.extend({
  aud: z.literal(TOKEN_AUDIENCES.mobile),
  sid: z.uuid(),
  entity_ids: z.array(EntityIdSchema).min(1),
  bos_role: StaffRoleKeySchema,
})
  .strict()
  .refine(...expiresWithin(TOKEN_LIFETIMES.mobileAccess));
export type MobileAccessClaims = z.infer<typeof MobileAccessClaims>;

/** Reasons the mobile auth routes give in `details.reason` of an `unauthorized` answer. */
export const MOBILE_AUTH_REASONS = [
  'invalid_credentials',
  'totp_required',
  'totp_invalid',
  'account_locked',
  'account_suspended',
  // A role that needs an authenticator app whose app is not set up yet: it is set up on the
  // website first, since the field app never shows the setup code.
  'totp_setup_required',
  'refresh_expired',
  'refresh_reused',
  'device_revoked',
  // SR1-M1: a person with an authenticator app whose phone last gave a code 12 hours ago or more
  // (or never, signed in before the rule): the app asks for the code (`/auth/mobile/second-factor`).
  'second_factor_due',
  // fu-phone-empty: a sign-in on a phone the office has asked to empty itself, refused before the
  // password or a code is read: the app empties itself and signs in again under a new installation.
  'phone_to_empty',
] as const;
export const MobileAuthReasonSchema = z.enum(MOBILE_AUTH_REASONS);
