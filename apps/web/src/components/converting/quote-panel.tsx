'use client';

import type { QuoteBuilderDto, QuoteDto } from '@shakti/contracts';
import { Button, Skeleton } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadQuoteBuilder } from '../../actions/quotes';
import { quoteHref } from '../../screens/quotes';
import { QuoteBuilder } from '../quotes/quote-builder';
import { PartFailure } from '../calling/signal';
import { useFormGuard } from '../leads/use-form-guard';
import { useQuery } from '../screens/use-command';

/**
 * The quote panel: the quote builder of the lead (the same form, the same command as `/quotes/new`)
 * opened in place. A quote made stays on this screen, with a link to its page.
 */
export function QuotePanel({
  entityId,
  opportunityId,
  onMade,
}: {
  entityId: number;
  opportunityId: string;
  onMade: () => void;
}) {
  const t = useTranslations('converting.quote');
  const { load, pending, failure } = useQuery<QuoteBuilderDto>();
  const [builder, setBuilder] = useState<QuoteBuilderDto | undefined>();
  const [made, setMade] = useState<QuoteDto | undefined>();
  // A new form after each quote made, so the lines start empty again.
  const [round, setRound] = useState(0);
  const boxes = useRef<HTMLDivElement>(null);
  const guard = useFormGuard(boxes);

  const read = useCallback(() => {
    load(() => loadQuoteBuilder({ entityId, opportunityId }), setBuilder);
  }, [load, entityId, opportunityId]);
  useEffect(read, [read]);

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {made === undefined ? null : (
        <NoticeBand
          tone="done"
          title={t('made', { number: made.quoteNo })}
          action={
            <span className="flex flex-wrap items-center gap-2">
              <Button asChild variant="secondary">
                <Link href={quoteHref(made.entityId, made.id)}>{t('open')}</Link>
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setMade(undefined);
                  setRound((n) => n + 1);
                }}
              >
                {t('another')}
              </Button>
            </span>
          }
        />
      )}
      {builder === undefined ? (
        failure === undefined || pending ? (
          <div aria-busy="true" aria-label={t('loading')} className="flex flex-col gap-3">
            <Skeleton className="h-control w-full" />
            <Skeleton className="h-control w-2/3" />
          </div>
        ) : (
          <PartFailure failure={failure} onRetry={read} />
        )
      ) : made !== undefined ? null : (
        <div ref={boxes} {...guard.boxes}>
          <QuoteBuilder
            key={round}
            builder={builder}
            onCreated={(quote) => {
              guard.saved();
              setMade(quote);
              onMade();
            }}
          />
        </div>
      )}
    </div>
  );
}
