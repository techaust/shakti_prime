import { Directory, File, Paths } from 'expo-file-system';

/**
 * F3: where the app keeps the photos it takes until the office has them (the owner's yes to
 * `expo-file-system`, 01-12-2026). The camera writes into the app's cache, which Android may empty
 * when the phone runs low on space, so each photo is copied into the app's own documents folder
 * when it is taken (F5: and the cache's copy deleted), and that copy is deleted once the office
 * answered `complete` for it. A drawn
 * signature is written there directly. The engine takes these as an option, so its tests keep
 * photos where they were taken.
 */
export interface PhotoFiles {
  /** A copy of the photo at `uri` in the app's documents folder; answers the copy's address. */
  keep(uri: string, name: string): Promise<string>;
  /** Bytes written as a new file in the documents folder; answers its address. */
  write(bytes: Uint8Array, name: string): Promise<string>;
  /** Deletes a kept copy once the office has the photo; a copy already gone is no error. */
  drop(uri: string): void;
}

const photosFolder = () => new Directory(Paths.document, 'photos');

function folder(): Directory {
  const photos = photosFolder();
  if (!photos.exists) photos.create({ intermediates: true, idempotent: true });
  return photos;
}

/** The files being written now, so that emptying the phone waits for each before it looks. */
const writing = new Set<Promise<string>>();
function written(work: Promise<string>): Promise<string> {
  writing.add(work);
  const done = () => writing.delete(work);
  work.then(done, done);
  return work;
}

async function copyIn(uri: string, name: string): Promise<string> {
  const copy = new File(folder(), name);
  if (copy.exists) copy.delete();
  const source = new File(uri);
  await source.copy(copy);
  // F5: the camera's cache copy is not left behind once the app has its own.
  try {
    if (source.uri !== copy.uri && source.exists) source.delete();
  } catch {
    // Already emptied by the phone: the app's copy is the one that counts.
  }
  return copy.uri;
}

async function writeIn(bytes: Uint8Array, name: string): Promise<string> {
  const file = new File(folder(), name);
  if (file.exists) file.delete();
  file.create();
  await file.write(bytes);
  return file.uri;
}

export const devicePhotoFiles: PhotoFiles = {
  keep: (uri, name) => written(copyIn(uri, name)),
  write: (bytes, name) => written(writeIn(bytes, name)),
  drop(uri) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // Already gone, or never the app's to delete: the office has the photo either way.
    }
  },
};

/** Deletes a file or a folder with all it holds; whether it is gone. */
function remove(entry: Directory | File): boolean {
  try {
    if (entry.exists) entry.delete();
  } catch {
    // Looked at below: one the phone already took away is gone too.
  }
  return !entry.exists;
}

/**
 * Every file the app keeps, whoever's: the photos' folder whole, and whatever is in the app's
 * cache, where the camera and the picture's reduction leave theirs (`Camera`, `ImageManipulator`)
 * and the phone's calls may keep an answer. Answers whether nothing is left of it. The cache is
 * the phone's to write in at any moment, so there only what could not be deleted counts as left.
 */
export const phoneFiles = {
  async empty(): Promise<boolean> {
    await Promise.allSettled([...writing]);
    const photos = photosFolder();
    const cache = new Directory(Paths.cache);
    const removed = [photos, ...(cache.exists ? cache.list() : [])].map(remove);
    return removed.every(Boolean) && !photosFolder().exists;
  },
};
