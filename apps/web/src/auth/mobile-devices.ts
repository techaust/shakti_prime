import {
  newId,
  type FieldStatus,
  type MobileAccountChangeReason,
  type MobileCheckRequest,
  type MobileDevice,
  type MobileDeviceRevokeReason,
} from '@shakti/contracts';
import { authDb, authSchema, mobileDevices, type AuthDb } from '@shakti/db/auth';
import { and, eq, isNotNull, isNull, ne, or, sql } from 'drizzle-orm';

/**
 * The phones the field app signs in from, as the auth module keeps them in `mobile_devices` through
 * the `auth_service` connection (docs/03-roadmap-appendix/phase4.md §6.4). Only the refresh token's
 * hash is stored. One installation holds one person's tokens at a time, so a sign-in signs out any
 * other person's live row on the same installation.
 */

/**
 * How long after a rotation the token it replaced is still taken as a retry whose answer was lost,
 * rather than as reuse (the lead's decision of 27-11-2026 on the early check).
 */
export const RETRY_SECONDS = 120;

/** What happened to a refresh token presented with its installation's id. */
export type RotateOutcome =
  | { kind: 'rotated'; userId: string; deviceId: string }
  /**
   * SR1-M1: the installation's live token, but its person has an authenticator app and last gave
   * a code on this phone at or before `secondFactorDueBefore` (or never on it). Nothing changes:
   * the token stays live, and the code is asked for (`/auth/mobile/second-factor`).
   */
  | { kind: 'codeDue'; userId: string; deviceId: string }
  /**
   * The token the last rotation replaced, presented again within `RETRY_SECONDS` of it: a retry
   * whose answer was lost. Nothing changes; the route answers that rotation's pair again.
   */
  | { kind: 'retried'; userId: string; deviceId: string; expiresAt: Date }
  /** The installation's live token, past its 30 days: the person signs in again. */
  | { kind: 'expired' }
  /**
   * Not the installation's live token: one already rotated away (presented a second time), or a
   * live token sent with another installation's id. A refresh ends the family it belongs to
   * (`refresh_reused`); a sign-out ends the phone it names only when the token is that phone's
   * own, replaced since, and `ended` says whether it did.
   */
  | { kind: 'reused'; userId: string; ended: boolean }
  /** The token of a phone already signed out. */
  | { kind: 'revoked' }
  /** Nothing is known of the token or the installation. */
  | { kind: 'unknown' };

/** What `rotate` answers for a token that is not the installation's live one. */
type NotLive = Exclude<RotateOutcome, { kind: 'rotated' } | { kind: 'codeDue' }>;

/** What a sign-in came to: the phone's row, or refused for an order to empty the installation. */
export type SignInOutcome = { kind: 'signedIn'; id: string } | { kind: 'toEmpty' };

/** fu-phone-empty: a phone's question, with what went when it says that it has emptied itself. */
export interface DeviceCheck {
  deviceId: string;
  presentedHash: string;
  emptied?: MobileCheckRequest['emptied'];
  now: Date;
}

export interface DeviceCheckAnswer {
  /** The sign-in the token belongs to, now or before its last rotation, is signed out. */
  ended: boolean;
  /** An order to empty the installation stands. */
  empty: boolean;
  /** The phone's person, when this call is the one that recorded it as emptied. */
  emptiedFor?: string;
}

/** Where a presented refresh token stands, read without rotating it (SR1-M1). */
export type PresentedOutcome =
  | {
      kind: 'live';
      userId: string;
      deviceId: string;
      /** Whether the person has an authenticator app: a person with none has no code to give. */
      twoFactorEnabled: boolean;
    }
  | NotLive;

export interface DeviceSignIn {
  userId: string;
  device: MobileDevice;
  refreshHash: string;
  expiresAt: Date;
  now: Date;
  /** When the sign-in verified an authenticator or backup code; null when it asked for none. */
  secondFactorAt?: Date | null;
}

export interface DeviceRotation {
  deviceId: string;
  presentedHash: string;
  newHash: string;
  expiresAt: Date;
  appVersion: string;
  now: Date;
  /**
   * SR1-M1, the refresh: a person with an authenticator app whose phone last gave a code at or
   * before this moment (or never) gets `codeDue`, and nothing rotates.
   */
  secondFactorDueBefore?: Date;
  /** SR1-M1, the code given again: recorded on the row in the same rotation. */
  secondFactorAt?: Date;
}

/** A presented token, to classify without rotating (`presented`). */
export type DevicePresentation = Pick<
  DeviceRotation,
  'deviceId' | 'presentedHash' | 'newHash' | 'now'
>;

/** A sign-out by refresh token. */
export interface DeviceTokenSignOut extends DevicePresentation {
  /** Whether rotations led from the presented token to the live one with this hash. */
  ledTo: (liveHash: string) => boolean;
}

/** What a sign-out with the phone's refresh token came to. */
export type TokenSignOutOutcome =
  | { kind: 'signedOut'; userId: string; deviceId: string }
  /** Not the phone's live token, or its sign-in had ended. */
  | Exclude<NotLive, { kind: 'retried' }>;

/**
 * G4: what a sync call's answer says of the phone's sync, and what the phone reported waiting on it
 * (`x-field-status`), when it did:
 * - `synced`: answered, and kept as when the phone last synced (failures cleared);
 * - `answered`: answered within the minute of the last kept one, so only the report is kept;
 * - `failed`: one more failure.
 */
export interface SyncRecord {
  outcome: 'synced' | 'answered' | 'failed';
  status?: FieldStatus | undefined;
}

/** Where a phone stands for an access token: live since `signedInAt`, signed out, or unknown. */
export type DeviceStanding =
  { kind: 'live'; signedInAt: Date } | { kind: 'revoked' } | { kind: 'unknown' };

export interface DeviceStore {
  /**
   * Signs the installation in for the person with a new token family. An installation the office
   * has asked to empty is signed in for nobody, and the refusal counts as the phone being told.
   */
  signIn(input: DeviceSignIn): Promise<SignInOutcome>;
  /**
   * fu-phone-empty: whether a sign-in on the installation is refused for an order to empty it,
   * looked up before the password or a code is read; `signIn` looks again. Counts as the phone
   * being told.
   */
  toEmpty(deviceId: string, now: Date): Promise<boolean>;
  /**
   * fu-phone-empty: answers a phone's question, changing no sign-in: nothing rotates or ends. The
   * order is found by the installation, whatever the token, since a phone whose last refresh was
   * lost holds an old one; the first such answer is kept as when the phone was told. That the
   * phone has emptied itself is recorded once, only of an order it was told, and only with a
   * token of its own.
   */
  check(input: DeviceCheck): Promise<DeviceCheckAnswer>;
  /** Rotates the installation's refresh token when the presented one is its live token. */
  rotate(input: DeviceRotation): Promise<RotateOutcome>;
  /**
   * SR1-M1: where a presented token stands, as `rotate` would find it, without rotating a live
   * one; a token that is not the installation's own ends its family exactly as `rotate` does.
   */
  presented(input: DevicePresentation): Promise<PresentedOutcome>;
  /** Signs the person's phone out; false when it was not signed in. */
  signOut(
    userId: string,
    deviceId: string,
    reason: MobileDeviceRevokeReason,
    now: Date,
  ): Promise<boolean>;
  /**
   * Signs the phone out with its own refresh token, for one that holds no access token: the live
   * one, or the one the last rotation replaced within the retry's time, which the refresh takes as
   * the phone's own too. Any other token is named as `rotate` names it. One of the phone's own
   * that was replaced longer ago ends the phone as it does there, since someone else may hold the
   * live one; a token of another phone or of nobody ends nothing: a sign-out reaches the phone that
   * sent its own token and no other.
   */
  signOutByToken(input: DeviceTokenSignOut): Promise<TokenSignOutOutcome>;
  standing(userId: string, deviceId: string): Promise<DeviceStanding>;
  /**
   * F5: the live phone's FCM token now, or none; a token is held by one phone at a time, so it is
   * cleared from any other row first. Answers false when the phone is no longer signed in. Every
   * sign-out clears the token (the custom migration's trigger), whichever path signs it out.
   */
  setPushToken(userId: string, deviceId: string, token: string | null, now: Date): Promise<boolean>;
  /**
   * Signs every phone of the person out when their password changes or is reset, or when they set
   * up an authenticator app, as their website sessions end (SECURITY §2); answers how many were
   * signed in. The commands that end sessions (`revokeUserSessions` and `signOutPhones` in the
   * domain) sign the phones out in their own transaction.
   */
  signOutEverywhere(userId: string, reason: MobileAccountChangeReason, now: Date): Promise<number>;
  /**
   * G4: records a sync call's answer on the live phone (docs/runs/phase4/g4-phase4-exit.md point
   * 3): an answered call sets `last_synced_at` and clears the failures; a failed one counts one
   * more since the first; a reported status replaces the last one. A phone signed out is left.
   */
  recordSync(userId: string, deviceId: string, record: SyncRecord, now: Date): Promise<void>;
}

const d = mobileDevices;
type Tx = Parameters<Parameters<AuthDb['transaction']>[0]>[0];

/** The installation's live row, as `rotate` reads it. */
interface LiveRow {
  id: string;
  userId: string;
  hash: string;
  expiresAt: Date;
  previousHash: string | null;
  rotatedAt: Date | null;
  secondFactorAt: Date | null;
  twoFactorEnabled: boolean;
}

/**
 * Where a presented token stands: the installation's live token (its row, locked), or the
 * outcome `rotate` answers for any other. A token that is not the installation's own (one already
 * rotated away, or a live one sent with another installation's id) ends its family here. For a
 * sign-out (`ledTo` given) only a token rotated away from this very installation does.
 */
async function classify(
  tx: Tx,
  input: DevicePresentation & Partial<DeviceTokenSignOut>,
): Promise<{ kind: 'live'; live: LiveRow } | { kind: 'other'; outcome: NotLive }> {
  const u = authSchema.users;
  // The installation's live row, locked (not its person's): a second refresh with the same token
  // waits here and then finds the token rotated away, so only one of them ever gets a new pair.
  const [live] = await tx
    .select({
      id: d.id,
      userId: d.userId,
      hash: d.refreshTokenHash,
      expiresAt: d.refreshExpiresAt,
      previousHash: d.previousRefreshTokenHash,
      rotatedAt: d.refreshRotatedAt,
      secondFactorAt: d.secondFactorAt,
      twoFactorEnabled: u.twoFactorEnabled,
    })
    .from(d)
    .innerJoin(u, eq(u.id, d.userId))
    .where(and(eq(d.deviceId, input.deviceId), isNull(d.revokedAt)))
    .limit(1)
    .for('update', { of: d });
  if (live?.hash === input.presentedHash) return { kind: 'live', live };
  // The token the last rotation replaced, again, soon after: its answer was lost on the way.
  // The rotation's token is derived from this one, so the same new hash proves it is that
  // rotation's retry; the pair is answered again and the row stays as it is.
  if (
    live?.previousHash === input.presentedHash &&
    live.rotatedAt !== null &&
    input.now.getTime() - live.rotatedAt.getTime() <= RETRY_SECONDS * 1000 &&
    live.hash === input.newHash
  ) {
    return {
      kind: 'other',
      outcome: {
        kind: 'retried',
        userId: live.userId,
        deviceId: input.deviceId,
        expiresAt: live.expiresAt,
      },
    };
  }
  const held = tx
    .select({ id: d.id, userId: d.userId, revokedAt: d.revokedAt })
    .from(d)
    .where(eq(d.refreshTokenHash, input.presentedHash))
    .limit(1);
  // A sign-out never changes the holder's row, so it does not lock it either: two phones sending
  // each other's tokens at once would each wait for the row the other holds.
  const [holder] = await (input.ledTo === undefined ? held.for('update') : held);
  if (holder !== undefined && holder.revokedAt !== null) {
    return { kind: 'other', outcome: { kind: 'revoked' } };
  }
  // A live token sent from another installation, or a retired token of this one: either way
  // someone else may hold it, so the family it belongs to ends.
  const target = holder ?? live;
  if (target !== undefined) {
    const ended = input.ledTo === undefined || (target === live && input.ledTo(live.hash));
    if (ended) {
      await tx
        .update(d)
        .set({ revokedAt: input.now, revokedReason: 'refresh_reused' })
        .where(and(eq(d.id, target.id), isNull(d.revokedAt)));
    }
    return { kind: 'other', outcome: { kind: 'reused', userId: target.userId, ended } };
  }
  const [signedOut] = await tx
    .select({ id: d.id })
    .from(d)
    .where(eq(d.deviceId, input.deviceId))
    .limit(1);
  return {
    kind: 'other',
    outcome: signedOut === undefined ? { kind: 'unknown' } : { kind: 'revoked' },
  };
}

/**
 * fu-phone-empty: where an order to empty the installation stands. One that stands is marked as
 * told by this very answer, unless it was before; a withdrawal at the same moment waits for this
 * one, or this one for it.
 */
async function emptyOrder(
  tx: Tx,
  deviceId: string,
  now: Date,
): Promise<'none' | 'standing' | 'carriedOut'> {
  const told = await tx
    .update(d)
    .set({ emptyToldAt: now })
    .where(and(eq(d.deviceId, deviceId), isNotNull(d.emptyAskedAt), isNull(d.emptyToldAt)))
    .returning({ id: d.id });
  if (told.length > 0) return 'standing';
  const orders = await tx
    .select({ emptiedAt: d.emptiedAt })
    .from(d)
    .where(and(eq(d.deviceId, deviceId), isNotNull(d.emptyAskedAt)));
  if (orders.length === 0) return 'none';
  return orders.some((o) => o.emptiedAt === null) ? 'standing' : 'carriedOut';
}

export const authDeviceStore: DeviceStore = {
  async signIn(input) {
    const id = newId();
    return authDb().transaction(async (tx) => {
      // One sign-in at a time on an installation, and every row of it held: an order to empty it
      // waits for this sign-in and then finds it, or is found here (fu-phone-empty). Without the
      // first lock, a row another person's sign-in adds meanwhile would be held by nobody.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`mobile_devices:${input.device.deviceId.toLowerCase()}`}, 0))`,
      );
      await tx
        .select({ id: d.id })
        .from(d)
        .where(eq(d.deviceId, input.device.deviceId))
        .orderBy(d.id)
        .for('update');
      // An installation that has emptied itself has dropped its id, so none comes back under it.
      if ((await emptyOrder(tx, input.device.deviceId, input.now)) !== 'none') {
        return { kind: 'toEmpty' };
      }
      // Another person's tokens on this installation end with this sign-in.
      await tx
        .update(d)
        .set({ revokedAt: input.now, revokedReason: 'signed_out' })
        .where(
          and(
            eq(d.deviceId, input.device.deviceId),
            ne(d.userId, input.userId),
            isNull(d.revokedAt),
          ),
        );
      const fields = {
        platform: input.device.platform,
        name: input.device.model ?? null,
        osVersion: input.device.osVersion ?? null,
        appVersion: input.device.appVersion,
        refreshTokenHash: input.refreshHash,
        refreshFamilyId: newId(),
        previousRefreshTokenHash: null,
        refreshRotatedAt: null,
        refreshExpiresAt: input.expiresAt,
        signedInAt: input.now,
        secondFactorAt: input.secondFactorAt ?? null,
        pushToken: input.device.pushToken ?? null,
        lastSeenAt: input.now,
        revokedAt: null,
        revokedReason: null,
        revokedBy: null,
      };
      const [row] = await tx
        .insert(d)
        .values({ id, userId: input.userId, deviceId: input.device.deviceId, ...fields })
        .onConflictDoUpdate({ target: [d.userId, d.deviceId], set: fields })
        .returning({ id: d.id });
      if (!row) throw new Error('the phone was not signed in');
      return { kind: 'signedIn', id: row.id };
    });
  },

  async toEmpty(deviceId, now) {
    return authDb().transaction(async (tx) => (await emptyOrder(tx, deviceId, now)) !== 'none');
  },

  async check(input) {
    return authDb().transaction(async (tx) => {
      const [own] = await tx
        .select({ revokedAt: d.revokedAt })
        .from(d)
        .where(
          and(
            eq(d.deviceId, input.deviceId),
            or(
              eq(d.refreshTokenHash, input.presentedHash),
              eq(d.previousRefreshTokenHash, input.presentedHash),
            ),
          ),
        )
        .limit(1);
      const ended = own !== undefined && own.revokedAt !== null;
      if (own !== undefined && input.emptied !== undefined) {
        const [done] = await tx
          .update(d)
          .set({
            emptiedAt: input.now,
            emptiedChanges: input.emptied.changes,
            emptiedPhotos: input.emptied.photos,
          })
          .where(and(eq(d.deviceId, input.deviceId), isNotNull(d.emptyToldAt), isNull(d.emptiedAt)))
          .returning({ userId: d.userId });
        if (done !== undefined) return { ended, empty: false, emptiedFor: done.userId };
      }
      const order = await emptyOrder(tx, input.deviceId, input.now);
      return { ended, empty: order === 'standing' };
    });
  },

  async rotate(input) {
    return authDb().transaction(async (tx) => {
      const found = await classify(tx, input);
      if (found.kind !== 'live') return found.outcome;
      const { live } = found;
      if (live.expiresAt.getTime() <= input.now.getTime()) return { kind: 'expired' };
      if (
        input.secondFactorDueBefore !== undefined &&
        live.twoFactorEnabled &&
        (live.secondFactorAt === null ||
          live.secondFactorAt.getTime() <= input.secondFactorDueBefore.getTime())
      ) {
        return { kind: 'codeDue', userId: live.userId, deviceId: input.deviceId };
      }
      await tx
        .update(d)
        .set({
          refreshTokenHash: input.newHash,
          refreshExpiresAt: input.expiresAt,
          previousRefreshTokenHash: live.hash,
          refreshRotatedAt: input.now,
          appVersion: input.appVersion,
          lastSeenAt: input.now,
          ...(input.secondFactorAt === undefined ? {} : { secondFactorAt: input.secondFactorAt }),
        })
        .where(eq(d.id, live.id));
      return { kind: 'rotated', userId: live.userId, deviceId: input.deviceId };
    });
  },

  async presented(input) {
    return authDb().transaction(async (tx) => {
      const found = await classify(tx, input);
      if (found.kind !== 'live') return found.outcome;
      if (found.live.expiresAt.getTime() <= input.now.getTime()) return { kind: 'expired' };
      return {
        kind: 'live',
        userId: found.live.userId,
        deviceId: input.deviceId,
        twoFactorEnabled: found.live.twoFactorEnabled,
      };
    });
  },

  async signOut(userId, deviceId, reason, now) {
    const rows = await authDb()
      .update(d)
      .set({ revokedAt: now, revokedReason: reason })
      .where(and(eq(d.userId, userId), eq(d.deviceId, deviceId), isNull(d.revokedAt)))
      .returning({ id: d.id });
    return rows.length > 0;
  },

  async signOutByToken(input) {
    return authDb().transaction(async (tx) => {
      const found = await classify(tx, input);
      let userId: string;
      if (found.kind === 'live') {
        if (found.live.expiresAt.getTime() <= input.now.getTime()) return { kind: 'expired' };
        userId = found.live.userId;
      } else {
        if (found.outcome.kind !== 'retried') return found.outcome;
        userId = found.outcome.userId;
      }
      // The row `classify` locked: the installation has one live row at most.
      await tx
        .update(d)
        .set({ revokedAt: input.now, revokedReason: 'signed_out' })
        .where(and(eq(d.userId, userId), eq(d.deviceId, input.deviceId), isNull(d.revokedAt)));
      return { kind: 'signedOut', userId, deviceId: input.deviceId };
    });
  },

  async signOutEverywhere(userId, reason, now) {
    const rows = await authDb()
      .update(d)
      .set({ revokedAt: now, revokedReason: reason })
      .where(and(eq(d.userId, userId), isNull(d.revokedAt)))
      .returning({ id: d.id });
    return rows.length;
  },

  async setPushToken(userId, deviceId, token, now) {
    return authDb().transaction(async (tx) => {
      if (token !== null) {
        await tx
          .update(d)
          .set({ pushToken: null })
          .where(and(eq(d.pushToken, token), or(ne(d.userId, userId), ne(d.deviceId, deviceId))));
      }
      const rows = await tx
        .update(d)
        .set({ pushToken: token, lastSeenAt: now })
        .where(and(eq(d.userId, userId), eq(d.deviceId, deviceId), isNull(d.revokedAt)))
        .returning({ id: d.id });
      return rows.length > 0;
    });
  },

  async recordSync(userId, deviceId, record, now) {
    const status =
      record.status === undefined
        ? {}
        : {
            photosWaiting: record.status.photos,
            oldestPhotoAt:
              record.status.oldestPhotoMinutes === null || record.status.photos === 0
                ? null
                : new Date(now.getTime() - record.status.oldestPhotoMinutes * 60_000),
            commandsWaiting: record.status.commands,
            statusReportedAt: now,
          };
    if (record.outcome === 'answered' && record.status === undefined) return;
    const sync =
      record.outcome === 'synced'
        ? { lastSyncedAt: now, syncFailures: 0, syncFailingSince: null }
        : record.outcome === 'failed'
          ? {
              syncFailures: sql`${d.syncFailures} + 1`,
              syncFailingSince: sql`coalesce(${d.syncFailingSince}, ${now.toISOString()}::timestamptz)`,
            }
          : {};
    await authDb()
      .update(d)
      .set({ ...sync, ...status, lastSeenAt: now })
      .where(and(eq(d.userId, userId), eq(d.deviceId, deviceId), isNull(d.revokedAt)));
  },

  async standing(userId, deviceId) {
    const [row] = await authDb()
      .select({ signedInAt: d.signedInAt, revokedAt: d.revokedAt })
      .from(d)
      .where(and(eq(d.userId, userId), eq(d.deviceId, deviceId)))
      .limit(1);
    if (row === undefined) return { kind: 'unknown' };
    return row.revokedAt === null
      ? { kind: 'live', signedInAt: row.signedInAt }
      : { kind: 'revoked' };
  },
};
