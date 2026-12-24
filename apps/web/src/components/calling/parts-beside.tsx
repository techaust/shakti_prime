'use client';

import { Skeleton } from '@shakti/ui';
import dynamic from 'next/dynamic';
import { whenHere } from './when-here';

// Parts of Calling, Converting and a lead's page whose code comes beside the page's own, so that
// the page answers sooner. Each keeps its place meanwhile. What the server draws is imported inside
// `dynamic()`, where Next sees it and has the browser fetch it with the page.

export const loadLastCall = whenHere(() => import('./last-call-line').then((m) => m.LastCallLine));
export const loadOutcomes = whenHere(() => import('./outcomes').then((m) => m.Outcomes));

/** Has something to say only once a call is saved or lost. */
export const LastCallLine = dynamic(loadLastCall, { loading: () => null });

export const CallArea = dynamic(
  whenHere(() => import('./call-area').then((m) => m.CallArea)),
  { loading: () => <Skeleton className="h-6 w-full" /> },
);

export const LeadBand = dynamic(
  whenHere(() => import('../leads/lead-band').then((m) => m.LeadBand)),
  { loading: () => <Skeleton className="h-14 w-full" /> },
);

export const Outcomes = dynamic(
  whenHere(() => import('./outcomes').then((m) => m.Outcomes)),
  { loading: () => <Skeleton className="h-52 w-full" /> },
);

export const LeadSearch = dynamic(
  whenHere(() => import('./lead-search').then((m) => m.LeadSearch)),
  { loading: () => <Skeleton className="h-20 w-full" /> },
);

/** A moment in the teams' tables: without this its formats would weigh on the page of one lead too. */
export const NearTime = dynamic(
  whenHere(() => import('./near-time').then((m) => m.NearTime)),
  { loading: () => null },
);
