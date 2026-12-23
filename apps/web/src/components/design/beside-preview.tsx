'use client';

import dynamic from 'next/dynamic';

/** The list beside its item for the server's part of the preview, fetched after the page. */
export const BesidePreview = dynamic(() =>
  import('@shakti/ui/list-beside').then((m) => m.ListBeside),
);
