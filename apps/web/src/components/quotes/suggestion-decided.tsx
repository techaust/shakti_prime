'use client';

import type { QuoteBuilderDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useState } from 'react';
import { editSuggestion } from '../../actions/agents';
import { customerHref } from '../../screens/customers';
import { quoteHref } from '../../screens/quotes';
import { FailureMessage } from '../screens/failure';
import { usePress } from '../screens/use-press';

/**
 * The quote builder opened from a suggestion that is decided already. It may be the person's own
 * approval, whose answer was lost: the kept press is asked about, and the page says so. The ways on
 * are the quote, while it is not sent, and the lead.
 */
export function SuggestionDecided({
  builder: { entityId, accountId, unsentQuote },
  itemId,
}: {
  builder: Pick<QuoteBuilderDto, 'entityId' | 'accountId' | 'unsentQuote'>;
  itemId: string;
}) {
  const t = useTranslations('quotes.builder');
  const [mine, setMine] = useState(false);
  const found = () => {
    setMine(true);
  };
  const approve = usePress(editSuggestion, { place: `suggestion:${itemId}`, onEarlier: found });
  return (
    <div className="flex flex-col gap-4">
      <NoticeBand
        tone={mine ? 'done' : 'plain'}
        title={t(mine ? 'suggestionApprovedEarlier' : 'suggestionDecided')}
        detail={
          unsentQuote === null
            ? t('suggestionDecidedNext')
            : t('suggestionDecidedQuote', { number: unsentQuote.quoteNo })
        }
        action={
          <>
            {unsentQuote === null ? null : (
              <Button asChild>
                <Link href={quoteHref(entityId, unsentQuote.id)}>{t('openUnsent')}</Link>
              </Button>
            )}
            <Button asChild variant="secondary">
              <Link href={customerHref(accountId, entityId)}>{t('openLead')}</Link>
            </Button>
          </>
        }
      />
      {approve.unsure ? (
        <div className="flex flex-col items-start gap-2">
          <FailureMessage failure={approve.failure} />
          <Button
            variant="secondary"
            pending={approve.pending}
            onClick={() => {
              approve.lookAgain(found);
            }}
          >
            {t('lookAgain')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
