'use client';

import dynamic from 'next/dynamic';

/** The form of a new quote, whose scripts the page before it, who the quote is for, does not fetch. */
export const QuoteForm = dynamic(() => import('./quote-builder').then((m) => m.QuoteBuilder));
