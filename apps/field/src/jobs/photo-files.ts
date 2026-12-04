import { Directory, File, Paths } from 'expo-file-system';

/**
 * F3: where the app keeps the photos it takes until the office has them (the owner's yes to
 * `expo-file-system`, 01-12-2026). The camera writes into the app's cache, which Android may empty
 * when the phone runs low on space, so each photo is copied into the app's own documents folder
 * when it is taken, and that copy is deleted once the office answered `complete` for it. A drawn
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

function folder(): Directory {
  const photos = new Directory(Paths.document, 'photos');
  if (!photos.exists) photos.create({ intermediates: true, idempotent: true });
  return photos;
}

export const devicePhotoFiles: PhotoFiles = {
  async keep(uri, name) {
    const copy = new File(folder(), name);
    if (copy.exists) copy.delete();
    await new File(uri).copy(copy);
    return copy.uri;
  },
  async write(bytes, name) {
    const file = new File(folder(), name);
    if (file.exists) file.delete();
    file.create();
    await file.write(bytes);
    return file.uri;
  },
  drop(uri) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      // Already gone, or never the app's to delete: the office has the photo either way.
    }
  },
};
