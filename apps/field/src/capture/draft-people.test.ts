import type { Database } from '@nozbe/watermelondb';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { createSyncEngine, forgetRecords, type NewPhoto, type SyncEngine } from '../sync/engine';
import { SYNC_TABLES } from '../sync/schema';
import { ENTITY, fakeOffice, officeId } from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import {
  draftsKey,
  dropLeftDrafts,
  formWasLost,
  LEFT_DRAFTS_MS,
  lostFormRead,
  noteDraftsOf,
} from './draft-people';

// Whose unsaved work is on a shared phone and until when (docs/07-security.md §2, Mobile): 30 days
// from the sign-out, then gone with the photos and the signature nothing else names.

logger.silence();
const [FIRST, SECOND] = [officeId(), officeId()];
const START = Date.parse('2026-12-01T04:00:00.000Z');
let n = 0;

function phone() {
  n += 1;
  const database = memoryDatabase(`people-${String(n)}`);
  const clock = { at: START };
  const files: string[] = [];
  const engineOf = (owner: string) =>
    createSyncEngine(database, fakeOffice().transport(), { owner, now: () => clock.at });
  const look = async (signedIn?: string) => {
    await dropLeftDrafts(
      {
        database,
        now: () => clock.at,
        files: { drop: (uri) => files.push(uri) },
        ...(signedIn === undefined ? {} : { signedIn }),
      },
      () => undefined,
    );
  };
  const keep = (owner: string, drafts: unknown) =>
    database.write(async () => {
      await noteDraftsOf(database, owner, clock.at);
      await database.localStorage.set(draftsKey(owner), drafts);
    });
  return { database, clock, files, engineOf, look, keep };
}

const photo = (name: string): NewPhoto => ({
  purpose: 'signature',
  entityId: ENTITY,
  uri: `file:///documents/photos/${name}`,
  name,
  contentType: 'image/png',
  size: 9_000,
  sha256: 'f'.repeat(64),
  takenAt: '2026-11-28T04:30:00.000Z',
});
const idsOf = async (database: Database, table: string) =>
  (await database.get(table).query().fetch()).map((row) => row.id).sort();
const signature = (database: Database, photoId: string) =>
  database.write(() =>
    database.get(SYNC_TABLES.signatures).create((row) => {
      row._setRaw('owner', FIRST);
      row._setRaw('project_id', officeId());
      row._setRaw('signer_name', 'Mohan Lal');
      row._setRaw('photo_id', photoId);
      row._setRaw('recorded_at', '2026-11-28T04:31:00.000Z');
    }),
  );
const command = (engine: SyncEngine, fileId: string) =>
  engine.enqueue({
    recordId: officeId(),
    collection: 'project_milestones',
    name: 'projects.handover.sign',
    input: { entityId: ENTITY, fileId },
    photos: [fileId],
  });

describe('the drafts of a person signed out for 30 days', () => {
  it('go with their photos and the signature begun, never with what a command still sends', async () => {
    const { database, clock, files, engineOf, look, keep } = phone();
    const engine = engineOf(FIRST);
    const signing = officeId();
    const inChecklist = await engine.addPhoto(photo('meter.jpg'));
    const inCommand = await engine.addPhoto(photo('sent-later.jpg'));
    const ofSignature = await engine.addPhoto(photo(`signature-${signing}.png`));
    const loose = await engine.addPhoto(photo('in-no-form.jpg'));
    await command(engine, inCommand);
    await signature(database, ofSignature);
    await signature(database, inCommand);
    await keep(FIRST, {
      checklist: { value: { answers: { a: { photos: [inChecklist, inCommand] } } } },
      signature: { value: { strokes: [], name: 'Mohan Lal', signatureId: signing } },
    });
    clock.at += LEFT_DRAFTS_MS - 1;
    await look(SECOND);
    expect(await idsOf(database, SYNC_TABLES.photos)).toHaveLength(4);
    expect(files).toEqual([]);

    clock.at += 1;
    await look(SECOND);
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeUndefined();
    expect(await idsOf(database, SYNC_TABLES.photos)).toEqual([inCommand, loose].sort());
    expect(await idsOf(database, SYNC_TABLES.signatures)).toHaveLength(1);
    expect([...files].sort()).toEqual([
      'file:///documents/photos/meter.jpg',
      `file:///documents/photos/signature-${signing}.png`,
    ]);
    expect(await formWasLost(database, FIRST)).toBe(true);
    expect(await formWasLost(database, SECOND)).toBe(false);
    await lostFormRead(database, FIRST);
    expect(await formWasLost(database, FIRST)).toBe(false);
  });

  it('stay for the person signed in, and for one whose phone’s clock was put back', async () => {
    const { database, clock, look, keep } = phone();
    const typed = { survey: { value: { staticLevelM: { text: '120', at: 1 } } } };
    await keep(FIRST, typed);
    await keep(SECOND, typed);
    clock.at += 2 * LEFT_DRAFTS_MS;
    await look(FIRST);
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeDefined();
    expect(await database.localStorage.get(draftsKey(SECOND))).toBeUndefined();
    // Put back by 90 days: the 30 days run from the first look after that.
    clock.at = START - 90 * 24 * 60 * 60_000;
    await look();
    clock.at += LEFT_DRAFTS_MS - 1;
    await look();
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeDefined();
    clock.at += 1;
    await look();
    expect(await database.localStorage.get(draftsKey(FIRST))).toBeUndefined();
  });

  it('say nothing of a person who had saved everything', async () => {
    const { database, clock, look, keep } = phone();
    await keep(FIRST, {});
    clock.at += LEFT_DRAFTS_MS;
    await look();
    expect(await formWasLost(database, FIRST)).toBe(false);
    expect(await database.localStorage.get('drafts.people')).toEqual({});
  });
});

describe('the photos the office has, at a sign-out', () => {
  it('leave with the records, but for one a command or an unsaved form still names', async () => {
    const { database, engineOf, keep } = phone();
    const engine = engineOf(FIRST);
    const photos = {
      done: await engine.addPhoto(photo('done.jpg')),
      inCommand: await engine.addPhoto(photo('in-command.jpg')),
      inForm: await engine.addPhoto(photo('in-form.jpg')),
      unsent: await engine.addPhoto(photo('unsent.jpg')),
    };
    await command(engine, photos.inCommand);
    await keep(FIRST, { checklist: { value: { photos: [photos.inForm] } } });
    await database.write(async () => {
      for (const row of await database.get(SYNC_TABLES.photos).query().fetch()) {
        if (row.id === photos.unsent) continue;
        await row.update((r) => {
          r._setRaw('file_id', officeId());
        });
      }
    });
    await forgetRecords(database);
    expect(await idsOf(database, SYNC_TABLES.photos)).toEqual(
      [photos.inCommand, photos.inForm, photos.unsent].sort(),
    );
  });
});
