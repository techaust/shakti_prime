'use client';

import { Skeleton } from '@shakti/ui';
import dynamic from 'next/dynamic';

// Parts of Calling, Converting and a lead's page whose code comes beside the page's own, so that
// the page answers sooner. Each keeps its place meanwhile.

export const loadLastCall = () => import('./last-call-line').then((m) => m.LastCallLine);
export const loadOutcomes = () => import('./outcomes').then((m) => m.Outcomes);

/** Has something to say only once a call is saved or lost. */
export const LastCallLine = dynamic(loadLastCall, { loading: () => null });

export const CallArea = dynamic(() => import('./call-area').then((m) => m.CallArea), {
  loading: () => <Skeleton className="h-6 w-full" />,
});

export const LeadBand = dynamic(() => import('../leads/lead-band').then((m) => m.LeadBand), {
  loading: () => <Skeleton className="h-14 w-full" />,
});

export const Outcomes = dynamic(loadOutcomes, {
  loading: () => <Skeleton className="h-52 w-full" />,
});

export const LeadSearch = dynamic(() => import('./lead-search').then((m) => m.LeadSearch), {
  loading: () => <Skeleton className="h-20 w-full" />,
});
