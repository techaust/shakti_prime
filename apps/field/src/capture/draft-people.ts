import type { Database, Model } from '@nozbe/watermelondb';
import type { PhotoFiles } from '../jobs/photo-files';
import type { OutboxModel, PhotoModel } from '../sync/models';
import { SYNC_TABLES } from '../sync/schema';

/*
 * Whose work not saved yet is on the phone (`drafts.ts`), and until when. A person's drafts stay
 * after a sign-out, whoever ended it, unseen by anybody else, for 30 days: they can hold a
 * customer's name and signature. Then they go with their photos, and the person who comes back
 * later is told once. Kept beside the drafts, in the phone's store; every change of the list is made
 * inside a write of the store, so two never cross.
 */

/** How long a person's drafts wait for them after they signed out. */
export const LEFT_DRAFTS_MS = 30 * 24 * 60 * 60_000;

/** The people with drafts on the phone, each with when they last signed out here, once they did. */
const PEOPLE_KEY = 'drafts.people';
type People = Record<string, number>;

export const draftsKey = (owner: string) => `drafts.${owner}`;
const lostKey = (owner: string) => `drafts.lost.${owner}`;

const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
/** The ids named anywhere in work kept on the phone: a photo's, a signature's. */
export const idsIn = (work: unknown): string[] => JSON.stringify(work ?? null).match(UUID) ?? [];

const peopleOf = async (database: Database): Promise<People> =>
  (await database.localStorage.get<People>(PEOPLE_KEY)) ?? {};

/** Lists the person: they begin a draft at `at`, or sign out then; inside a write of the store. */
export async function noteDraftsOf(database: Database, owner: string, at: number): Promise<void> {
  await database.localStorage.set(PEOPLE_KEY, { ...(await peopleOf(database)), [owner]: at });
}

/** As `noteDraftsOf`, only for a person who is on the list. */
export async function noteIfDrafts(database: Database, owner: string, at: number): Promise<void> {
  if ((await peopleOf(database))[owner] !== undefined) await noteDraftsOf(database, owner, at);
}

/** Every photo and signature that a command not sent yet names, whoever made it. */
async function idsInCommands(database: Database): Promise<Set<string>> {
  const rows = await database.get<OutboxModel>(SYNC_TABLES.outbox).query().fetch();
  return new Set(rows.flatMap((row) => idsIn([row.input, row.photos])));
}

/** Every photo and signature that work on the phone still names: a command, or anyone's draft. */
export async function idsInWork(database: Database): Promise<Set<string>> {
  const ids = await idsInCommands(database);
  for (const owner of Object.keys(await peopleOf(database))) {
    for (const id of idsIn(await database.localStorage.get(draftsKey(owner)))) ids.add(id);
  }
  return ids;
}

/** Every draft on the phone as it is written down, whoever's. */
export async function everyDraft(
  database: Database,
): Promise<readonly { kind: string; value: unknown }[]> {
  const all = await Promise.all(
    Object.keys(await peopleOf(database)).map((owner) =>
      database.localStorage.get<Record<string, { kind: string; value: unknown }>>(draftsKey(owner)),
    ),
  );
  return all.flatMap((drafts) => Object.values(drafts ?? {}));
}

export interface LeftDrafts {
  database: Database;
  now: () => number;
  /** Where the photos are kept, whose files go too. */
  files?: Pick<PhotoFiles, 'drop'> | undefined;
  /** The person signed in, whose drafts stay however long they have been away from the phone. */
  signedIn?: string;
}

/**
 * Takes away the drafts of everyone signed out for 30 days, with the photos and the signature that
 * nothing else names, and remembers to tell each. `forget` drops what the app holds in memory. Were
 * the app closed halfway, the next look goes on, since the person leaves the list last.
 */
export async function dropLeftDrafts(
  { database, now, files, signedIn }: LeftDrafts,
  forget: (owner: string) => void,
): Promise<void> {
  if (Object.keys(await peopleOf(database)).every((owner) => owner === signedIn)) return;
  const dropped: string[] = [];
  await database.write(async () => {
    const store = database.localStorage;
    for (const [owner, at] of Object.entries(await peopleOf(database))) {
      if (owner === signedIn) continue;
      // The phone's clock was put back since: the days are counted from now.
      if (at > now()) await noteDraftsOf(database, owner, now());
      if (now() - at < LEFT_DRAFTS_MS) continue;
      const drafts = await store.get<Record<string, unknown>>(draftsKey(owner));
      if (drafts !== undefined && Object.keys(drafts).length > 0) {
        await store.set(lostKey(owner), true);
        dropped.push(...(await removeWhatHangs(database, idsIn(drafts))));
      }
      forget(owner);
      await store.remove(draftsKey(owner));
      const people = Object.entries(await peopleOf(database));
      await store.set(PEOPLE_KEY, Object.fromEntries(people.filter(([id]) => id !== owner)));
    }
  });
  for (const uri of dropped) files?.drop(uri);
}

/** Removes the photos named by drafts that go, and their signatures; answers the photos' files. */
async function removeWhatHangs(database: Database, ids: readonly string[]): Promise<string[]> {
  const waiting = await idsInCommands(database);
  const photos = await database.get<PhotoModel>(SYNC_TABLES.photos).query().fetch();
  const hanging = photos.filter(
    (photo) =>
      !waiting.has(photo.id) &&
      // A signature's photo is named by its file, which carries the signature's id.
      ids.some((id) => id === photo.id || photo.uri.includes(id)),
  );
  const gone = new Set(hanging.map((photo) => photo.id));
  const signatures = await database.get<Model>(SYNC_TABLES.signatures).query().fetch();
  const uris = hanging.map((photo) => photo.uri);
  await database.batch(
    ...signatures
      .filter((row) => gone.has(String(row._getRaw('photo_id'))))
      .map((row) => row.prepareDestroyPermanently()),
    ...hanging.map((photo) => photo.prepareDestroyPermanently()),
  );
  return uris;
}

/** Whether a form of the person's was taken off the phone while they were away. */
export const formWasLost = async (database: Database, owner: string): Promise<boolean> =>
  (await database.localStorage.get<boolean>(lostKey(owner))) === true;

/** The person has read that it was. */
export const lostFormRead = (database: Database, owner: string): Promise<void> =>
  database.localStorage.remove(lostKey(owner));
