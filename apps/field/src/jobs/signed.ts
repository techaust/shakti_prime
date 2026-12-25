import type { Database, Model } from '@nozbe/watermelondb';
import type { OutboxModel } from '../sync/models';

/**
 * The jobs whose customer's signature the office has, taken on this phone. The signature's own row
 * leaves the phone once the office has it, and no record from the office tells of one, so without
 * this the job would ask the customer to sign again. The signer's name goes at a sign-out, as every
 * customer's does; that the job was signed, and when, stays.
 */
export interface Signed {
  recordedAt: string;
  /** The signature's photo on the phone. */
  photoId: string;
  signerName?: string;
}

const KEY = 'jobs.signed';
type ByJob = Record<string, Signed>;

export const readSigned = async (database: Database): Promise<ByJob> =>
  (await database.localStorage.get<ByJob>(KEY)) ?? {};

/** Inside a write of the store. */
export async function noteSigned(
  database: Database,
  projectId: string,
  signed: Signed,
): Promise<void> {
  await database.localStorage.set(KEY, { ...(await readSigned(database)), [projectId]: signed });
}

/**
 * The office took a command: where it is a signature, the job is signed, as its own row on the phone
 * tells, or the command itself where an app closed at the press kept no row. The later of two stays.
 */
export async function noteTaken(
  database: Database,
  command: Pick<OutboxModel, 'name' | 'input' | 'photos' | 'clientTime'>,
  rows: readonly Model[],
  { signedOut }: { signedOut: boolean },
): Promise<void> {
  const { input, photos, clientTime } = command;
  const [photoId] = photos;
  if (command.name !== 'projects.handover.sign' || photoId === undefined) return;
  const [row] = rows;
  const recordedAt = row === undefined ? clientTime : String(row._getRaw('recorded_at'));
  const projectId = String(input.projectId);
  const before = (await readSigned(database))[projectId];
  if (before !== undefined && before.recordedAt > recordedAt) return;
  await noteSigned(database, projectId, {
    recordedAt,
    photoId,
    ...(signedOut ? {} : { signerName: String(input.signerName) }),
  });
}

/** The person has seen that the office did not take these signatures: the jobs are not signed. */
export async function notSigned(database: Database, photoIds: readonly string[]): Promise<void> {
  const signed = Object.entries(await readSigned(database));
  const left = signed.filter(([, { photoId }]) => !photoIds.includes(photoId));
  if (left.length < signed.length) await database.localStorage.set(KEY, Object.fromEntries(left));
}

export async function forgetSignerNames(database: Database): Promise<void> {
  const signed = Object.entries(await readSigned(database));
  if (signed.length === 0) return;
  await database.localStorage.set(
    KEY,
    Object.fromEntries(
      signed.map(([id, { recordedAt, photoId }]) => [id, { recordedAt, photoId }]),
    ),
  );
}
