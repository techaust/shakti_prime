import type { Database } from '@nozbe/watermelondb';

/**
 * The jobs whose customer signed on this phone. The signature's own row leaves the phone once the
 * office has it, and no record from the office tells of one, so without this the job would ask the
 * customer to sign again. The signer's name goes at a sign-out, as every customer's does; that the
 * job was signed, and when, stays.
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

/** Inside a write of the store, with the signature's own row. */
export async function noteSigned(
  database: Database,
  projectId: string,
  signed: Signed,
): Promise<void> {
  await database.localStorage.set(KEY, { ...(await readSigned(database)), [projectId]: signed });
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
