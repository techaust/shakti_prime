'use client';

import dynamic from 'next/dynamic';

/** The pairs, fetched with the one view of the customers list that shows them. */
export const PairsPart = dynamic(() => import('./pairs-list').then((m) => m.PairsList));
