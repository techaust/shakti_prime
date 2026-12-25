import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { timestamps } from './columns';
import { users } from './identity';
import { principals } from './principals';

/**
 * The field app's phones (docs/03-roadmap-appendix/phase4.md §6.4, docs/06-api.md §2): one row per
 * person and installation of the app, holding the current refresh token's hash (never the token),
 * its family and the push token. Owned by the auth module through `auth_service`, which signs a
 * phone in, rotates its refresh token and signs it out; `app_user` reads the columns that hold no
 * secret and signs a phone out (`field.device.revoke`, column grants in the custom migration).
 *
 * One installation holds one person's tokens at a time, so at most one row per installation is
 * live (not revoked): a sign-in on the installation signs any other person's row out.
 */
export const mobileDevices = pgTable(
  'mobile_devices',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    /** The installation's id, generated once by the app; the `sid` of its access tokens. */
    deviceId: uuid('device_id').notNull(),
    platform: text('platform').notNull().default('android'),
    /** The phone's model as the app reported it. */
    name: text('name'),
    osVersion: text('os_version'),
    appVersion: text('app_version').notNull(),
    /** SHA-256 of the current refresh token, in hex; the token itself is never stored. */
    refreshTokenHash: text('refresh_token_hash').notNull(),
    /**
     * The hash the last rotation replaced, and when: the same token presented again within
     * 120 seconds is a retry whose answer was lost and gets that rotation's pair again; later it is
     * reuse and ends the family.
     */
    previousRefreshTokenHash: text('previous_refresh_token_hash'),
    refreshRotatedAt: timestamp('refresh_rotated_at', { withTimezone: true }),
    /** Set at sign-in and kept by every rotation; presenting a retired token revokes it. */
    refreshFamilyId: uuid('refresh_family_id').notNull(),
    refreshExpiresAt: timestamp('refresh_expires_at', { withTimezone: true }).notNull(),
    /** When the family began: an access token issued before it is refused. */
    signedInAt: timestamp('signed_in_at', { withTimezone: true }).notNull(),
    /**
     * SR1-M1: when the phone's person last gave an authenticator code (or a backup code) on it, at
     * its sign-in or again since. A person with an app whose code is 12 hours old or more, or who
     * signed in before this column (null), gives one again before the next refresh. Written only
     * by the auth module (`auth_service`); `app_user` and `app_reader` have no grant on it.
     */
    secondFactorAt: timestamp('second_factor_at', { withTimezone: true }),
    /**
     * The phone's FCM token (F5), cleared by every sign-out (a trigger of the custom migration) and
     * replaced through `POST /auth/mobile/push-token`; read only by the notify worker's definer.
     */
    pushToken: text('push_token'),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),
    // G4 (docs/runs/phase4/g4-phase4-exit.md point 3): how the phone's sync stands, written by the
    // mobile routes' front after each sync answer, for Phones and the `field.sync_failing` and
    // `field.uploads_pending` alerts.
    /** The last sync call (pull or push) the office answered. */
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true }),
    /**
     * Sync calls that failed since the last one answered: a server failure, or a push whose first
     * command was refused for now. A refusal for good or a conflict is the person's, not counted.
     */
    syncFailures: integer('sync_failures').notNull().default(0),
    /** The first of those failures; null while none. */
    syncFailingSince: timestamp('sync_failing_since', { withTimezone: true }),
    /**
     * What the phone said waits on it with its last pull (`x-field-status`): photos not yet with
     * the office, when the oldest of them was taken (from its age as the phone reported it), and
     * commands not yet sent; null until a phone reports.
     */
    photosWaiting: integer('photos_waiting'),
    oldestPhotoAt: timestamp('oldest_photo_at', { withTimezone: true }),
    commandsWaiting: integer('commands_waiting'),
    statusReportedAt: timestamp('status_reported_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: text('revoked_reason'),
    /** Who signed the phone out from the web; null when the app or the server did. */
    revokedBy: uuid('revoked_by').references(() => principals.id),
    // fu-phone-empty: the office asks a lost phone to remove everything the app keeps on it. The
    // order stands from `empty_asked_at` until the phone says it is done, or is taken back before
    // the phone was told; the guard trigger of the custom migration holds who may write it.
    /** When the order was given; with who gave it (`field.device.empty`), on a phone signed out. */
    emptyAskedAt: timestamp('empty_asked_at', { withTimezone: true }),
    emptyAskedBy: uuid('empty_asked_by').references(() => principals.id),
    /** When the phone was first answered with the order; from then on it may already be empty. */
    emptyToldAt: timestamp('empty_told_at', { withTimezone: true }),
    /** When the app said it had removed everything: its own word, which ends the row for good. */
    emptiedAt: timestamp('emptied_at', { withTimezone: true }),
    /**
     * What had not reached the office and went with it, as the app counted it just before; both
     * null when it could not.
     */
    emptiedChanges: integer('emptied_changes'),
    emptiedPhotos: integer('emptied_photos'),
    ...timestamps,
  },
  (t) => [
    unique('mobile_devices_user_device_unique').on(t.userId, t.deviceId),
    unique('mobile_devices_refresh_token_hash_unique').on(t.refreshTokenHash),
    uniqueIndex('mobile_devices_live_device_idx')
      .on(t.deviceId)
      .where(sql`${t.revokedAt} is null`),
    index('mobile_devices_revoked_by_idx').on(t.revokedBy),
    index('mobile_devices_empty_asked_by_idx')
      .on(t.emptyAskedBy)
      .where(sql`${t.emptyAskedBy} is not null`),
    // fu-phone-empty: a phone's calls look its rows up by installation, signed out ones too: an
    // order, the token of a sign-in that ended, and everyone who used the phone.
    index('mobile_devices_device_idx').on(t.deviceId),
    // F5: a push token FCM says is gone is forgotten by its value, and a token is held by one
    // live phone at a time (the push-token route clears it from any other row).
    index('mobile_devices_push_token_idx')
      .on(t.pushToken)
      .where(sql`${t.pushToken} is not null`),
    check('mobile_devices_platform_check', sql`${t.platform} in ('android')`),
    check('mobile_devices_name_length_check', sql`char_length(${t.name}) between 1 and 80`),
    check(
      'mobile_devices_os_version_length_check',
      sql`char_length(${t.osVersion}) between 1 and 20`,
    ),
    check(
      'mobile_devices_app_version_check',
      sql`${t.appVersion} ~ '^[0-9]{1,4}\\.[0-9]{1,4}\\.[0-9]{1,6}$'`,
    ),
    check('mobile_devices_refresh_token_hash_check', sql`${t.refreshTokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'mobile_devices_previous_hash_check',
      sql`${t.previousRefreshTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'mobile_devices_rotation_pair_check',
      sql`(${t.previousRefreshTokenHash} is null) = (${t.refreshRotatedAt} is null)`,
    ),
    check(
      'mobile_devices_push_token_length_check',
      sql`char_length(${t.pushToken}) between 1 and 4096`,
    ),
    check(
      'mobile_devices_revoked_reason_check',
      sql`${t.revokedReason} in ('signed_out', 'revoked', 'refresh_reused', 'password_changed', 'role_changed', 'suspended', 'totp_reset', 'totp_enrolled')`,
    ),
    // G4: the sync counts, and what the phone reported, each whole or absent.
    check(
      'mobile_devices_sync_failures_check',
      sql`${t.syncFailures} >= 0 and (${t.syncFailures} = 0) = (${t.syncFailingSince} is null)`,
    ),
    check(
      'mobile_devices_field_status_check',
      sql`(${t.statusReportedAt} is null) = (${t.photosWaiting} is null)
          and (${t.statusReportedAt} is null) = (${t.commandsWaiting} is null)
          and (${t.photosWaiting} is null or ${t.photosWaiting} >= 0)
          and (${t.commandsWaiting} is null or ${t.commandsWaiting} >= 0)
          and (${t.oldestPhotoAt} is null or coalesce(${t.photosWaiting}, 0) > 0)`,
    ),
    check(
      'mobile_devices_revoked_pair_check',
      sql`(${t.revokedAt} is null) = (${t.revokedReason} is null)`,
    ),
    // fu-phone-empty: an order names who gave it and stands only on a phone signed out, so no
    // phone signs in with one; the phone is told of an order, and empty only once it was told; the
    // counts come, both or neither, with the word that it is done.
    check(
      'mobile_devices_empty_asked_check',
      sql`(${t.emptyAskedAt} is null) = (${t.emptyAskedBy} is null)
          and (${t.emptyAskedAt} is null or ${t.revokedAt} is not null)`,
    ),
    check(
      'mobile_devices_empty_told_check',
      sql`(${t.emptyToldAt} is null or ${t.emptyAskedAt} is not null)
          and (${t.emptiedAt} is null or ${t.emptyToldAt} is not null)`,
    ),
    check(
      'mobile_devices_emptied_check',
      sql`(${t.emptiedAt} is not null or ${t.emptiedChanges} is null)
          and (${t.emptiedChanges} is null) = (${t.emptiedPhotos} is null)
          and (${t.emptiedChanges} is null or ${t.emptiedChanges} >= 0)
          and (${t.emptiedPhotos} is null or ${t.emptiedPhotos} >= 0)`,
    ),
  ],
);
