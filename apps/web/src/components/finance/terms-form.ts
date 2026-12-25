'use client';

import dynamic from 'next/dynamic';

/** The form of a new version, apart from the terms in force, which do not download it. */
export const TermsEditor = dynamic(() => import('./terms-editor').then((m) => m.TermsEditor));
