'use client';

import type { InboxItemDto, QuoteSuggestionDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { quoteSuggestion } from '../../actions/agents';
import { QuoteLinesTable, QuoteTotals } from '../quotes/quote-tables';
import { SizingSummary } from '../quotes/sizing-summary';
import { ErrorFact, FailureMessage } from '../screens/failure';
import { useQuery } from '../screens/use-command';

/**
 * AG1: the quote panel of a Sizing & Quote agent's suggestion on its Inbox card
 * (docs/03-roadmap-appendix/phase6.md §5). Read when the card renders, under the viewer: the
 * sizing it rests on in words, as the quote builder shows it; the customer's tier; each line's
 * name, quantity and tier price with its availability (quantities only for a viewer who reads
 * stock, H2); the tax and the total, from `sales.quote.preview`; and whether the lead was sized
 * again since or already has a quote. Nothing priced is stored with the suggestion.
 */
export function QuoteSuggestionPanel({ item }: { item: InboxItemDto }) {
  const t = useTranslations('agents.quotePanel');
  const builder = useTranslations('quotes.builder');
  const read = useQuery<QuoteSuggestionDto>();
  const [suggestion, setSuggestion] = useState<QuoteSuggestionDto | undefined>();
  const { load } = read;

  useEffect(() => {
    load(() => quoteSuggestion({ entityId: item.entityId, itemId: item.id }), setSuggestion);
  }, [load, item.entityId, item.id]);

  if (suggestion === undefined) {
    return (
      <div aria-busy={read.pending} className="text-text-muted text-sm">
        {read.failure === undefined ? <p>{t('loading')}</p> : null}
        <FailureMessage failure={read.failure} />
      </div>
    );
  }
  const problem = suggestion.problem;
  return (
    <section aria-label={t('label')} className="flex min-w-0 flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-text-muted">{t('sizing')}</dt>
        <dd>
          <SizingSummary sizing={suggestion.sizing} />
        </dd>
        <dt className="text-text-muted">{builder('tier')}</dt>
        <dd>{suggestion.tierName ?? builder('tierNone')}</dd>
        <dt className="text-text-muted">{builder('scheme')}</dt>
        <dd>{builder(`schemes.${suggestion.scheme}`)}</dd>
      </dl>
      {suggestion.sizedAgain ? (
        <p role="note" className="text-danger text-sm">
          {t('sizedAgain')}
        </p>
      ) : null}
      {suggestion.liveQuote ? (
        <p role="note" className="text-sm">
          {t('liveQuote')}
        </p>
      ) : null}
      {problem === null ? null : (
        <p role="note" className="text-text-muted text-sm">
          <ErrorFact reason={problem} />
        </p>
      )}
      {suggestion.preview === null ? null : (
        <>
          {/* Beside the list there is room for what a person decides on: the item, how many, the rate,
              the amount and the stock. The line's number, HSN, taxable value and GST stand in the
              builder, and the taxes in the totals under it. */}
          <div className="min-w-0 [&_table]:min-w-0 [&_:is(th,td):is(:nth-child(1),:nth-child(3),:nth-child(6),:nth-child(7))]:hidden">
            <QuoteLinesTable
              lines={suggestion.preview.lines}
              caption={t('linesCaption')}
              availability={suggestion.availability ?? undefined}
            />
          </div>
          <QuoteTotals
            totals={suggestion.preview.totals}
            supplyKind={suggestion.preview.supplyKind}
          />
        </>
      )}
    </section>
  );
}
