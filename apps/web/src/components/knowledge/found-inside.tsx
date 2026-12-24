'use client';

import dynamic from 'next/dynamic';

/** The places inside files (`WordsInside`), which load when a person first looks for words. */
export const FoundInside = dynamic(() => import('./words-inside').then((m) => m.WordsInside));

/** Why the list of files could not be read. */
export const FilesFailure = dynamic(() =>
  import('../screens/failure').then((m) => m.FailureMessage),
);
