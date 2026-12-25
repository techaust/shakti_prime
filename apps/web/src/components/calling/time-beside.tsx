'use client';

import dynamic from 'next/dynamic';
import { whenHere } from './when-here';

/**
 * A moment in the teams' tables, whose code comes beside the page's: its formats would else weigh on
 * Calling and Converting with one lead open too. Apart from `parts-beside.tsx`, since Home has such
 * a table and none of the parts of a call.
 */
export const NearTime = dynamic(
  whenHere(() => import('./near-time').then((m) => m.NearTime)),
  { loading: () => null },
);
