'use client';

import dynamic from 'next/dynamic';

/**
 * The parts a person works, fetched after the page: the design preview is close to its limit, and
 * the parts have entries of their own so that a page loads only those it uses.
 */
export const ControlsPreview = dynamic(() =>
  import('./controls-gallery').then((m) => m.ControlsGallery),
);
