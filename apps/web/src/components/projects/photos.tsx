'use client';

import type { PhotoCaptureDto } from '@shakti/contracts';
import { useState } from 'react';
import { PhotoPlace } from '../files/photo-place';
import { PictureViewer } from '../files/picture-viewer';

export interface SitePhoto {
  fileId: string;
  /** What it shows, in words. */
  alt: string;
  /** Where and when it was taken, when the phone wrote it down. */
  capture: PhotoCaptureDto | null;
}

/**
 * Photos of one thing, one at a time and larger on a press, each with where and when it was taken.
 * Only the photo shown is fetched.
 */
export function Photos({ photos }: { photos: readonly SitePhoto[] }) {
  const [at, setAt] = useState(0);
  const shown = photos[at] ?? photos[0];
  if (shown === undefined) return null;
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <PictureViewer
        files={photos.map((photo) => ({ id: photo.fileId, alt: photo.alt }))}
        shown={Math.min(at, photos.length - 1)}
        onShow={setAt}
      />
      <figcaption>
        <PhotoPlace capture={shown.capture} />
      </figcaption>
    </figure>
  );
}
