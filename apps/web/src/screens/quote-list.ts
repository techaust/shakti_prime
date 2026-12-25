// What `/quotes` shows of a quote: which view, and what the quote needs. Browser code: types only
// from the contracts.
import type { QuoteView, QuoteViewRowDto } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { QUOTE_VIEWS } from './contract-values';
import { isOneOf } from './customers';
import { QUOTE_STATE_TONE } from './quotes';
import { daysBetween, one, type AddressParams } from './sales-lists';

/** The view the address names; the quotes that need a follow-up for anything else. */
export function quoteViewOf(params: AddressParams): QuoteView {
  const view = one(params, 'view');
  return view !== undefined && isOneOf(QUOTE_VIEWS, view) ? view : 'follow_up';
}

/** A quote that can still be accepted runs out first in the open views; the others open newest first. */
export function opensSoonestFirst(view: QuoteView): boolean {
  return view !== 'accepted' && view !== 'all';
}

/** The words of `quotes.list.needs` for what a quote needs, with the badge's colour. */
export interface QuoteNeed {
  tone: StatusTone;
  /** A key of `quotes.list.needs`, or the state itself. */
  badge: 'runsOutToday' | 'runsOutTomorrow' | 'state';
  line:
    'quoteAgain' | 'sentNoAnswer' | 'noAnswer' | 'sendIt' | 'accepted' | 'superseded' | 'withdrawn';
}

/** What a quote needs at `now`, the moment the page was drawn. */
export function quoteNeed(
  row: Pick<QuoteViewRowDto, 'state' | 'validUntil' | 'sentAt'>,
  now: string,
): QuoteNeed {
  const { state } = row;
  switch (state) {
    case 'expired':
      return { tone: QUOTE_STATE_TONE[state], badge: 'state', line: 'quoteAgain' };
    case 'accepted':
    case 'superseded':
    case 'withdrawn':
      return { tone: QUOTE_STATE_TONE[state], badge: 'state', line: state };
    case 'draft':
    case 'sent': {
      const line = state === 'draft' ? 'sendIt' : row.sentAt === null ? 'noAnswer' : 'sentNoAnswer';
      const left = daysBetween(now, row.validUntil);
      if (left > 1) return { tone: QUOTE_STATE_TONE[state], badge: 'state', line };
      return { tone: 'warning', badge: left === 1 ? 'runsOutTomorrow' : 'runsOutToday', line };
    }
  }
}
