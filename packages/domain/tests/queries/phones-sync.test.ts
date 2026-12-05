import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestMobileDevice,
  createTestPrincipal,
  createTestUser,
} from '@shakti/db/testing';
import { afterAll, describe, expect, it } from 'vitest';
import { listMobileDevices } from '../../src/queries/field/devices';

// G4 (docs/runs/phase4/g4-phase4-exit.md point 4): Admin › Team members › Phones shows how each
// phone's sync stands, read from the columns the mobile routes keep through `auth_service`.

afterAll(closeDb);

describe('a phone’s sync on Phones', () => {
  it('lists when it last synced, the failures since, and what waited on it at its last report', async () => {
    const person = await createTestUser([{ entityId: 1, roleKey: 'field_engineer' }]);
    const failing = await createTestMobileDevice(person.id);
    const synced = await createTestMobileDevice(person.id);
    const fresh = await createTestMobileDevice(person.id);
    await asMigrator(
      (m) => m`
        update mobile_devices set
          last_synced_at = '2026-12-01T05:00:00Z', sync_failures = 6,
          sync_failing_since = '2026-12-01T05:30:00Z', photos_waiting = 2,
          oldest_photo_at = '2026-11-30T09:00:00Z', commands_waiting = 14,
          status_reported_at = '2026-12-01T05:00:00Z'
        where id = ${failing}`,
    );
    await asMigrator(
      (m) => m`
        update mobile_devices set
          last_synced_at = '2026-12-02T05:00:00Z', photos_waiting = 0, commands_waiting = 0,
          status_reported_at = '2026-12-02T05:00:00Z'
        where id = ${synced}`,
    );
    const pm = await createTestPrincipal('project_manager', [1]);
    const listed = await asPrincipal(pm, (ctx) => listMobileDevices(ctx, { userId: person.id }));
    const byId = new Map(listed.map((p) => [p.id, p]));

    expect(byId.get(failing)).toMatchObject({
      lastSyncedAt: '2026-12-01T05:00:00.000Z',
      syncFailures: 6,
      syncFailingSince: '2026-12-01T05:30:00.000Z',
      waiting: {
        changes: 14,
        photos: 2,
        oldestPhotoAt: '2026-11-30T09:00:00.000Z',
        reportedAt: '2026-12-01T05:00:00.000Z',
      },
    });
    expect(byId.get(synced)).toMatchObject({
      lastSyncedAt: '2026-12-02T05:00:00.000Z',
      syncFailures: 0,
      syncFailingSince: null,
      waiting: { changes: 0, photos: 0, oldestPhotoAt: null },
    });
    expect(byId.get(fresh)).toMatchObject({
      lastSyncedAt: null,
      syncFailures: 0,
      syncFailingSince: null,
      waiting: null,
    });
  });
});
