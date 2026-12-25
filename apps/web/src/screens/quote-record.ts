// What the page of one quote says of it: the band, and what happened. Browser code: types only from
// the contracts.
import type { QuoteDto } from '@shakti/contracts';

/** What happened to a quote, by its own columns. */
export interface QuoteEvent {
  what: 'made' | 'sent' | 'accepted' | 'superseded' | 'withdrawn' | 'withdrawnFor' | 'ranOut';
  at: string;
}

/**
 * What happened to a quote, the newest first. Only what the quote itself keeps: who sent it and how
 * is in the activity log, and a quote sent before the time was kept has no line for it.
 */
export function quoteEvents(
  quote: Pick<
    QuoteDto,
    'state' | 'createdAt' | 'sentAt' | 'stateChangedAt' | 'validUntil' | 'withdrawnForId'
  >,
): QuoteEvent[] {
  const events: QuoteEvent[] = [{ what: 'made', at: quote.createdAt }];
  if (quote.sentAt !== null) events.push({ what: 'sent', at: quote.sentAt });
  switch (quote.state) {
    case 'accepted':
    case 'superseded':
      events.push({ what: quote.state, at: quote.stateChangedAt });
      break;
    case 'withdrawn':
      events.push({
        what: quote.withdrawnForId === null ? 'withdrawn' : 'withdrawnFor',
        at: quote.stateChangedAt,
      });
      break;
    case 'expired':
      events.push({ what: 'ranOut', at: quote.validUntil });
      break;
    case 'draft':
    case 'sent':
  }
  return events.reverse();
}

/** What the page's band says first of a quote that still waits for something, or that ran out. */
export type QuoteBand = 'preparing' | 'late' | 'send' | 'notSent' | 'answer' | 'ranOut' | undefined;

export function quoteBand(
  quote: Pick<QuoteDto, 'state' | 'pdfFileId' | 'canSend'>,
  /** The page asked for the document as often as it does, and it has not come. */
  late: boolean,
): QuoteBand {
  if (quote.state === 'expired') return 'ranOut';
  if (quote.state === 'sent') return 'answer';
  if (quote.state !== 'draft') return undefined;
  if (quote.pdfFileId === null) return late ? 'late' : 'preparing';
  return quote.canSend ? 'send' : 'notSent';
}
