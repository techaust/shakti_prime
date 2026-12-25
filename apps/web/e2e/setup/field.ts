// F1's phone fixtures (`e2e/field-phones.spec.ts`), written by the seed on the host as the table
// owner, as the auth module writes them: the snapshot phone at fixed times, and one phone per
// project signed in again on every run, so its journey always finds it to sign out. The refresh
// hashes are random: no token exists behind them. fu-phone-empty: each owner also has phones to
// lose, whose token the journey holds so that it can answer as the app would; an emptied phone's
// row is final, so they are made anew.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import { createHash, randomBytes } from 'node:crypto';
import {
  FIELD_PHONES,
  lostPhoneOf,
  phoneColleagueOf,
  PROJECTS,
  type ProjectName,
} from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

async function signedInPhone(
  m: Sql,
  userId: string,
  phone: {
    deviceId: string;
    model: string;
    appVersion: string;
    signedInAt: string;
    lastSeenAt: string;
  },
): Promise<void> {
  const hash = randomBytes(32).toString('hex');
  await m`insert into mobile_devices (id, user_id, device_id, name, os_version, app_version,
            refresh_token_hash, refresh_family_id, refresh_expires_at, signed_in_at, last_seen_at)
          values (${newId()}, ${userId}, ${phone.deviceId}, ${phone.model}, '14', ${phone.appVersion},
                  ${hash}, ${newId()}, now() + interval '30 days', ${phone.signedInAt},
                  ${phone.lastSeenAt})
          on conflict (user_id, device_id) do update set
            name = excluded.name, app_version = excluded.app_version,
            refresh_token_hash = excluded.refresh_token_hash,
            refresh_family_id = excluded.refresh_family_id,
            refresh_expires_at = excluded.refresh_expires_at,
            previous_refresh_token_hash = null, refresh_rotated_at = null,
            signed_in_at = excluded.signed_in_at, last_seen_at = excluded.last_seen_at,
            revoked_at = null, revoked_reason = null, revoked_by = null`;
}

const LOST = Object.keys(FIELD_PHONES.lost) as (keyof typeof FIELD_PHONES.lost)[];

/** Makes the phone fixtures for the snapshot caller and each project's phone owner. */
export async function ensureFieldPhones(
  snapshotCallerId: string,
  executiveId: string,
  owners: Record<ProjectName, string>,
): Promise<void> {
  await asMigrator(async (m) => {
    await signedInPhone(m, snapshotCallerId, FIELD_PHONES.snapshot);
    // G4: the snapshot phone's sync lines, at fixed times.
    const { sync } = FIELD_PHONES.snapshot;
    await m`update mobile_devices set last_synced_at = ${sync.lastSyncedAt}, sync_failures = 0,
              sync_failing_since = null, photos_waiting = ${sync.photosWaiting},
              oldest_photo_at = ${sync.oldestPhotoAt}, commands_waiting = ${sync.commandsWaiting},
              status_reported_at = ${sync.lastSyncedAt}
            where user_id = ${snapshotCallerId} and device_id = ${FIELD_PHONES.snapshot.deviceId}`;
    const gone = FIELD_PHONES.snapshotEmptied;
    const goneHash = randomBytes(32).toString('hex');
    await m`insert into mobile_devices (id, user_id, device_id, name, os_version, app_version,
              refresh_token_hash, refresh_family_id, refresh_expires_at, signed_in_at, last_seen_at,
              last_synced_at, revoked_at, revoked_reason, revoked_by, empty_asked_at,
              empty_asked_by, empty_told_at, emptied_at, emptied_changes, emptied_photos)
            values (${newId()}, ${snapshotCallerId}, ${gone.deviceId}, ${gone.model}, '14',
                    ${gone.appVersion}, ${goneHash}, ${newId()}, now() + interval '30 days',
                    ${gone.signedInAt}, ${gone.lastSeenAt}, ${gone.lastSeenAt}, ${gone.askedAt},
                    'revoked', ${executiveId}, ${gone.askedAt}, ${executiveId}, ${gone.toldAt},
                    ${gone.emptiedAt}, ${gone.changes}, ${gone.photos})
            on conflict (user_id, device_id) do nothing`;
    const now = new Date().toISOString();
    for (const project of PROJECTS) {
      for (const by of LOST) {
        const phone = lostPhoneOf(project, by);
        await m`delete from privacy_incidents where mobile_device_id in
                  (select id from mobile_devices where device_id = ${phone.deviceId})`;
        await m`delete from mobile_devices where device_id = ${phone.deviceId}`;
        let holder = owners[project];
        if (by === 'shared') {
          // Used by the owner first, who signed out with work waiting; the colleague has it now.
          await m`insert into mobile_devices (id, user_id, device_id, name, os_version, app_version,
                    refresh_token_hash, refresh_family_id, refresh_expires_at, signed_in_at,
                    last_seen_at, last_synced_at, commands_waiting, photos_waiting,
                    oldest_photo_at, status_reported_at, revoked_at, revoked_reason)
                  values (${newId()}, ${holder}, ${phone.deviceId}, ${phone.model}, '14', '1.0.0',
                          ${randomBytes(32).toString('hex')}, ${newId()}, now() + interval '30 days',
                          now() - interval '2 days', now() - interval '1 day',
                          now() - interval '1 day', 3, 2, now() - interval '1 day',
                          now() - interval '1 day', now() - interval '1 day', 'signed_out')`;
          holder = owners[phoneColleagueOf(project)];
        }
        await m`insert into mobile_devices (id, user_id, device_id, name, os_version, app_version,
                  refresh_token_hash, refresh_family_id, refresh_expires_at, signed_in_at,
                  last_seen_at, last_synced_at, commands_waiting, photos_waiting,
                  oldest_photo_at, status_reported_at)
                values (${newId()}, ${holder}, ${phone.deviceId}, ${phone.model}, '14',
                        '1.0.0', ${createHash('sha256').update(phone.refreshToken).digest('hex')},
                        ${newId()}, now() + interval '30 days', ${now}, ${now}, ${now},
                        ${phone.waiting.changes}, ${phone.waiting.photos}, ${now}, ${now})`;
      }
      await signedInPhone(m, owners[project], {
        deviceId: FIELD_PHONES.owners[project].deviceId,
        model: FIELD_PHONES.ownerModel,
        appVersion: '1.0.0',
        signedInAt: now,
        lastSeenAt: now,
      });
    }
  });
}
