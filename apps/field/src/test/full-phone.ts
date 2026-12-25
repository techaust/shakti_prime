import type { Database } from '@nozbe/watermelondb';
import * as FileSystem from 'expo-file-system';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import * as KvStore from 'expo-sqlite/kv-store';
import { draftsKey, noteDraftsOf } from '../capture/draft-people';
import { SECURE_KEYS } from '../auth/token-store';
import { fieldSchema, LAST_SYNC_KEY, OWNER_KEY, SYNC_TABLES } from '../sync/schema';
import { rawRows } from './memory-database';

/**
 * A phone with something in every place the app keeps anything, filled from the app's own schema
 * and keys and not from a list here, and what of it is left, read from the stand-ins themselves:
 * a table, a file or a key that a later slice adds and an emptying forgets is found.
 */

export const values = (SecureStore as unknown as { __values: Map<string, string> }).__values;
export const files = (
  FileSystem as unknown as { __files: Map<string, { size: number; sha256: string }> }
).__files;
export const stuckFiles = (FileSystem as unknown as { __stuck: Set<string> }).__stuck;
export const looks = (KvStore as unknown as { __values: Map<string, string> }).__values;
export const alerts = (
  Notifications as unknown as {
    __alerts: {
      permission: { granted: boolean; canAskAgain: boolean; status: string };
      token: string | undefined;
      dropped: number;
      shown: number;
      dropFails: string | undefined;
      dropAfter: Promise<void> | undefined;
    };
  }
).__alerts;

export const PHOTOS = 'file:///documents/photos';
export const CACHE = 'file:///cache';
/** What the marker and the app's versions are kept under: all that may stay. */
export const MAY_STAY = /^shakti\.(emptying|minimum_version|latest_version)$/;

const FIRST_DRAWER = '01a21d7b-ba63-77bb-afdc-c19e89ce0001';
const SECOND_DRAWER = '01a21d7b-ba63-77bb-afdc-c19e89ce0002';

/** One row in every table of the schema, each column with a value of its type. */
export async function fillStore(database: Database): Promise<void> {
  await database.write(async () => {
    for (const { name, columnArray } of Object.values(fieldSchema.tables)) {
      await database.get(name).create((row) => {
        for (const column of columnArray) {
          row._setRaw(
            column.name,
            column.type === 'number' ? 1 : column.type === 'boolean' ? false : '{}',
          );
        }
        if (name === SYNC_TABLES.photos) row._setRaw('file_id', null);
      });
    }
    for (const person of [FIRST_DRAWER, SECOND_DRAWER]) {
      await noteDraftsOf(database, person, Date.now());
      await database.localStorage.set(draftsKey(person), {
        'step:one': { kind: 'step', projectId: 'one', value: { note: 'Asked for a second panel' } },
      });
    }
    await database.localStorage.set(OWNER_KEY, FIRST_DRAWER);
    await database.localStorage.set(LAST_SYNC_KEY, Date.now());
  });
}

/**
 * What two people handed over that no command holds: a refused claim opened again, a check-in the
 * phone is finding the place of, and a signature drawn. Each with its photo, as the app keeps it.
 * Answers the claim's id.
 */
export async function fillHandedOver(database: Database): Promise<string> {
  const claimId = 'c1a1d7b0-ba63-47bb-afdc-c19e89ce0001';
  const checkInId = 'c4ec7b00-ba63-47bb-afdc-c19e89ce0002';
  const kept = (owner: string, name: string) =>
    database.get(SYNC_TABLES.photos).create((row) => {
      files.set(`${PHOTOS}/${name}`, { size: 90_000, sha256: 'f'.repeat(64) });
      row._setRaw('owner', owner);
      row._setRaw('uri', `${PHOTOS}/${name}`);
    });
  await database.write(async () => {
    const receipt = await kept(FIRST_DRAWER, 'receipt.jpg');
    const selfie = await kept(SECOND_DRAWER, 'check-in.jpg');
    await kept(SECOND_DRAWER, 'signature-two.png');
    const claim = { id: claimId, entityId: 1, known: false, lines: [] };
    await database.localStorage.set(draftsKey(FIRST_DRAWER), {
      [`claim:${claimId}:`]: {
        kind: `claim:${claimId}`,
        projectId: null,
        value: {
          claim,
          saved: null,
          localPhotos: [receipt.id],
          refused: {
            name: 'finance.expense.claim.create',
            reason: 'expense_project_missing',
            lines: [],
          },
        },
      },
      // One begun and never handed over is a form.
      'claim:begun:': {
        kind: 'claim:begun',
        projectId: null,
        value: { claim: { ...claim, id: 'begun' }, saved: null, localPhotos: [] },
      },
    });
    await database.localStorage.set(draftsKey(SECOND_DRAWER), {
      [`check-in:${checkInId}:`]: {
        kind: `check-in:${checkInId}`,
        projectId: null,
        value: { id: checkInId, type: 'office_in', entityId: 1, photoId: selfie.id },
      },
      'signature:': {
        kind: 'signature',
        projectId: 'one',
        value: { strokes: [], name: 'Mohan Lal' },
      },
    });
  });
  return claimId;
}

export function fillFiles(): void {
  const file = { size: 90_000, sha256: 'f'.repeat(64) };
  files.set(`${PHOTOS}/site.jpg`, file);
  files.set(`${PHOTOS}/signature-one.png`, file);
  files.set(`${CACHE}/Camera/left-behind.jpg`, file);
  files.set(`${CACHE}/ImageManipulator/left-behind.jpg`, file);
  files.set(`${CACHE}/loose.jpg`, file);
}

/** A value under every key the app has, but the marker of a phone emptying itself. */
export function fillKeys(): void {
  for (const key of SECURE_KEYS) {
    if (key !== 'shakti.emptying' && !values.has(key)) values.set(key, '{}');
  }
  looks.set('shakti.look', '{"theme":"dark"}');
  alerts.shown = 3;
}

/** Everything still on the phone but the marker and the versions, by where it lies. */
export async function leftOn(database: Database): Promise<string[]> {
  const rows = await rawRows(database);
  return [
    ...[...rows].flatMap(([table, held]) => (held.length === 0 ? [] : [`table ${table}`])),
    ...[...files.keys()].map((uri) => `file ${uri}`),
    ...[...values.keys()].filter((key) => !MAY_STAY.test(key)).map((key) => `key ${key}`),
    ...[...looks.keys()].map((key) => `key ${key}`),
    ...(alerts.shown > 0 ? ['alerts shown'] : []),
  ];
}

/** A phone with nothing on it at all, as before the app's first start. */
export function newPhone(): void {
  for (const store of [values, files, looks]) store.clear();
  stuckFiles.clear();
  alerts.permission = { granted: true, canAskAgain: true, status: 'granted' };
  alerts.token = 'alerts of this phone';
  alerts.dropped = 0;
  alerts.shown = 0;
  alerts.dropFails = undefined;
  alerts.dropAfter = undefined;
}
