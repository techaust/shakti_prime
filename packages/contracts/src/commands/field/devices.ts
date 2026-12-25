import { z } from 'zod';
import { SemverSchema } from '../../api/common';
import type { SessionRevokeReason } from '../../auth/enums';
import { IdSchema } from '../../ids';

/**
 * The field app's phones (docs/03-roadmap-appendix/phase4.md §6.4): one row of `mobile_devices` per
 * person and installation, holding the refresh token's hash, its family and the push token, none
 * of which leaves the auth module. A phone is signed out by the app itself (`signed_out`), from
 * Admin › People (`revoked`, `field.device.revoke`), by the server when a refresh token
 * is presented a second time (`refresh_reused`), or with the person's website sessions when their
 * account changes (`MOBILE_ACCOUNT_CHANGE_REASONS`, the sessions' own reasons).
 */
export const MOBILE_ACCOUNT_CHANGE_REASONS = [
  'password_changed',
  'role_changed',
  'suspended',
  'totp_reset',
  'totp_enrolled',
] as const satisfies readonly SessionRevokeReason[];
export type MobileAccountChangeReason = (typeof MOBILE_ACCOUNT_CHANGE_REASONS)[number];

export const MOBILE_DEVICE_REVOKE_REASONS = [
  'signed_out',
  'revoked',
  'refresh_reused',
  ...MOBILE_ACCOUNT_CHANGE_REASONS,
] as const;
export const MobileDeviceRevokeReasonSchema = z.enum(MOBILE_DEVICE_REVOKE_REASONS);
export type MobileDeviceRevokeReason = z.infer<typeof MobileDeviceRevokeReasonSchema>;

/** `field.device.revoke`: signs one phone out; its next call is refused with `device_revoked`. */
export const RevokeMobileDeviceInput = z.object({ id: IdSchema }).strict();
export type RevokeMobileDeviceInput = z.infer<typeof RevokeMobileDeviceInput>;

export const RevokedMobileDeviceDto = z
  .object({ id: IdSchema, userId: IdSchema, revokedAt: z.iso.datetime() })
  .strict();
export type RevokedMobileDeviceDto = z.infer<typeof RevokedMobileDeviceDto>;

/** What the question to empty a phone stands on: the sign-in the page showed (`assertAsRead()`). */
export const PhoneAsRead = z.object({ signedInAt: z.iso.datetime() }).strict();

/**
 * fu-phone-empty: `field.device.empty`, for a phone reported lost: signs it out when it still is
 * signed in, and orders the app to remove everything it keeps, for every company and everyone who
 * used it, the work not yet sent included. That work is gone for good, so the screen asks first
 * and the input says it did, and names the sign-in it asked of: a phone found meanwhile, whose
 * person signed in on it again, is not emptied unseen.
 */
export const EmptyMobileDeviceInput = z
  .object({ id: IdSchema, confirm: z.literal(true), seen: PhoneAsRead })
  .strict();
export type EmptyMobileDeviceInput = z.infer<typeof EmptyMobileDeviceInput>;

export const EmptyMobileDeviceDto = z
  .object({
    id: IdSchema,
    userId: IdSchema,
    /** When the phone was signed out: with the order, or before it by whoever did. */
    revokedAt: z.iso.datetime(),
    emptyAskedAt: z.iso.datetime(),
    /**
     * Whoever gave it may enter the loss in the register of privacy incidents (`privacy.write`);
     * for anyone else the people who may are told.
     */
    mayRecord: z.boolean(),
  })
  .strict();
export type EmptyMobileDeviceDto = z.infer<typeof EmptyMobileDeviceDto>;

/** `field.device.empty.withdraw`: takes the order back while the phone has not been told. */
export const WithdrawMobileDeviceEmptyInput = z.object({ id: IdSchema }).strict();
export type WithdrawMobileDeviceEmptyInput = z.infer<typeof WithdrawMobileDeviceEmptyInput>;

export const WithdrawMobileDeviceEmptyDto = z.object({ id: IdSchema, userId: IdSchema }).strict();
export type WithdrawMobileDeviceEmptyDto = z.infer<typeof WithdrawMobileDeviceEmptyDto>;

/** The phones of one person, for their page in Admin › People and in People › Phones. */
export const ListMobileDevicesInput = z.object({ userId: IdSchema }).strict();
export type ListMobileDevicesInput = z.infer<typeof ListMobileDevicesInput>;

/** One phone as the web sees it: never a token, a hash, a family or the push token. */
export const MobileDeviceDto = z
  .object({
    id: IdSchema,
    userId: IdSchema,
    /** The phone's model as the app reported it, when it did. */
    name: z.string().min(1).max(80).nullable(),
    platform: z.literal('android'),
    appVersion: SemverSchema,
    signedInAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime().nullable(),
    revokedAt: z.iso.datetime().nullable(),
    revokedReason: MobileDeviceRevokeReasonSchema.nullable(),
    // G4: how the phone's sync stands (docs/runs/phase4/g4-phase4-exit.md points 3 and 4).
    /** The last sync call the office answered in full. */
    lastSyncedAt: z.iso.datetime().nullable(),
    /** Sync calls that failed in a row since then, and since when; 0 and null when none. */
    syncFailures: z.number().int().min(0),
    syncFailingSince: z.iso.datetime().nullable(),
    /** What waited on the phone at its last report (`x-field-status`), or null before one. */
    waiting: z
      .object({
        changes: z.number().int().min(0),
        photos: z.number().int().min(0),
        /** When the oldest photo waiting was taken, by the phone's report. */
        oldestPhotoAt: z.iso.datetime().nullable(),
        reportedAt: z.iso.datetime(),
      })
      .strict()
      .nullable(),
    /**
     * fu-phone-empty: where the order to empty the phone stands, or null with none. `toldAt` and
     * `emptied` are the phone's own word; nothing else says that it was reached.
     */
    empty: z
      .object({
        askedAt: z.iso.datetime(),
        toldAt: z.iso.datetime().nullable(),
        /**
         * When the app said it had removed everything, and what had not reached the office; both
         * counts null when the phone could not count it.
         */
        emptied: z
          .object({
            at: z.iso.datetime(),
            changes: z.number().int().min(0).nullable(),
            photos: z.number().int().min(0).nullable(),
          })
          .strict()
          .nullable(),
        /** The caller may enter the loss in the register of privacy incidents (`privacy.write`). */
        mayRecord: z.boolean(),
      })
      .strict()
      .nullable(),
    /**
     * fu-phone-empty: the phone said it was empty under the sign-in of a colleague who used it
     * after this person, whose work went with it. That alone is told: not whose, where or when.
     */
    emptiedWithColleague: z.boolean(),
  })
  .strict();
export type MobileDeviceDto = z.infer<typeof MobileDeviceDto>;

export const MobileDeviceListDto = z.array(MobileDeviceDto);
export type MobileDeviceListDto = z.infer<typeof MobileDeviceListDto>;

/** The people whose phones the caller may sign out, by name: the page Phones (fu-phone-empty). */
export const ListPhonePeopleInput = z
  .object({
    /** One person's line alone, for their own page. */
    userId: IdSchema.optional(),
    /** Part of a name. */
    q: z.string().trim().max(80).optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListPhonePeopleInput = z.input<typeof ListPhonePeopleInput>;

/**
 * A person who has signed in to the field app: their name, the companies of the request they work
 * in, and their phones in short. Never a role, an email, a website sign-in or an invitation, which
 * stay with Admin › Team members.
 */
export const PhonePersonDto = z
  .object({
    userId: IdSchema,
    name: z.string(),
    entityIds: z.array(z.number().int().positive()),
    phones: z.number().int().min(1),
    signedIn: z.number().int().min(0),
    /** Phones with an order to empty them that they have not said is done. */
    emptying: z.number().int().min(0),
    lastSeenAt: z.iso.datetime().nullable(),
  })
  .strict();
export type PhonePersonDto = z.infer<typeof PhonePersonDto>;

export const PhonePeoplePageDto = z
  .object({ items: z.array(PhonePersonDto), nextCursor: z.string().nullable() })
  .strict();
export type PhonePeoplePageDto = z.infer<typeof PhonePeoplePageDto>;
