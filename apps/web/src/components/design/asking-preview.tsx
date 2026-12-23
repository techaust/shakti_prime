'use client';

import dynamic from 'next/dynamic';

/**
 * The parts of the preview that a person works, fetched after the page, which is close to its
 * limit; each part has an entry of its own, so a screen loads only those it uses.
 */
export const AskingPreview = dynamic(() => import('./asking-gallery').then((m) => m.AskingParts));
export const SortedTablePreview = dynamic(() =>
  import('./asking-gallery').then((m) => m.SortedTable),
);
export const BesidePreview = dynamic(() =>
  import('@shakti/ui/list-beside').then((m) => m.ListBeside),
);
