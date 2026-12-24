'use client';

import dynamic from 'next/dynamic';

// What Files shows only some people, or only when it is asked, each loaded when it is shown.

/** The places inside files, once a person looks for words. */
export const FoundInside = dynamic(() => import('./words-inside').then((m) => m.WordsInside));

/** Add a file, for who may change the vault. */
export const AddFile = dynamic(() => import('./add-file-button').then((m) => m.AddFileButton));
