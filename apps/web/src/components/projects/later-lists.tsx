'use client';

import dynamic from 'next/dynamic';

// The lists of Projects that one view shows, or a part of it now and then: each comes with the view
// that shows it, so the way in, Needs attention, does not carry them.
export const ContractsList = dynamic(() => import('./contracts-list').then((m) => m.ContractsList));
export const FinishedList = dynamic(() => import('./finished-list').then((m) => m.FinishedList));
export const HeldList = dynamic(() => import('./held-list').then((m) => m.HeldList));
