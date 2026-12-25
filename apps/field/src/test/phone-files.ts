import type { PhotoFiles } from '../jobs/photo-files';
import type { PhotoTransport } from '../sync/engine';

/** The app's documents folder in memory, as `devicePhotoFiles` keeps it: a name holds one file. */
export function phoneFiles() {
  const inFolder = new Set<string>();
  const put = (name: string) => {
    const uri = `file:///documents/photos/${name}`;
    inFolder.add(uri);
    return Promise.resolve(uri);
  };
  const files: PhotoFiles = {
    keep: (_uri, name) => put(name),
    write: (_bytes, name) => put(name),
    drop: (uri) => {
      inFolder.delete(uri);
    },
    list: () => [...inFolder],
  };
  return {
    files,
    inFolder,
    /** The office's upload routes, which can be sent only a photo the folder still holds. */
    sending: (photos: PhotoTransport): PhotoTransport => ({
      ...photos,
      send: (signed, photo, onProgress) =>
        inFolder.has(photo.uri)
          ? photos.send(signed, photo, onProgress)
          : Promise.resolve({ ok: false, reason: 'photo_missing' }),
    }),
  };
}
