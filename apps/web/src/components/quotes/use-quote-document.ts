'use client';

import type { QuoteDto } from '@shakti/contracts';
import { useEffect, useEffectEvent, useState } from 'react';
import { getQuote } from '../../actions/quotes';
import { settle } from '../screens/settle';

/** How often the page asks whether the document is ready, and how many times before it says so. */
export const PDF_POLL_MS = 3_000;
export const PDF_POLL_TRIES = 20;

/**
 * Reads a quote again every few seconds until its document, which the render worker makes, is
 * there; answers whether it has taken too long. An answer that comes after the quote moved on (it
 * was sent, withdrawn) is of a quote that is no more, and is dropped.
 */
export function useQuoteDocument(quote: QuoteDto, arrived: (quote: QuoteDto) => void): boolean {
  const [tries, setTries] = useState(0);
  const waiting = quote.pdfFileId === null && quote.state === 'draft';
  const { entityId, id } = quote;
  const answered = useEffectEvent((found: QuoteDto | undefined) => {
    if (found !== undefined) arrived(found);
    setTries((n) => n + 1);
  });
  useEffect(() => {
    if (!waiting || tries >= PDF_POLL_TRIES) return;
    let current = true;
    const timer = setTimeout(() => {
      void settle(() => getQuote({ entityId, quoteId: id })).then((result) => {
        if (current) answered(result.ok ? result.data : undefined);
      });
    }, PDF_POLL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [waiting, tries, entityId, id]);
  return tries >= PDF_POLL_TRIES;
}
