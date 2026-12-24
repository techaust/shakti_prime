'use client';

import type { LeadRowDto, LeadRowsPageDto, LeadView } from '@shakti/contracts';
import { Button, StatusBadge, useFocusTargets } from '@shakti/ui';
import { CallingIcon } from '@shakti/ui/icons';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { listLeadRows } from '../../actions/leads-list';
import { formatCount } from '../../screens/format';
import { leadPageHref } from '../../screens/lead-page';
import type { LeadsAddress } from '../../screens/leads-list';
import { ShortTime } from '../calling/near-time';
import { PartFailure, SignalPlace } from '../calling/signal';
import { ListFoot } from '../screens/list-foot';
import { usePages } from '../screens/use-pages';
import { usePart } from '../screens/use-part';
import { useSizeWords } from './size-words';
import { WaitBadge } from './wait-badge';

// The question who takes the lead comes when it is first asked.
const loadQuestion = () => import('./answered-question').then((m) => m.AnsweredQuestion);

/** Where a lead is and what it wants: "Bagru, 3 HP", with its company where several are viewed. */
function usePlace(companies: Readonly<Record<number, string>> | undefined) {
  const t = useTranslations('calling.wants');
  const size = useSizeWords();
  return (lead: LeadRowDto) =>
    [lead.village, size(lead.size) ?? t(lead.segment), companies?.[lead.entityId]]
      .filter((part) => part !== undefined && part !== null && part !== '')
      .join(', ');
}

/**
 * One view of the leads list (docs/runs/phase7/vs-customers.md, point 9): who, what the lead waits
 * for, with whom, its stage and since when, and one button a row: Give out where nobody has the
 * lead and the reader may, else Call, which opens the lead with its call. A number that may not be
 * called has no button, and the row says why.
 */
export function LeadsList({
  initial,
  view,
  filters,
  own,
  companies,
  empty,
}: {
  initial: LeadRowsPageDto;
  view: LeadView;
  filters: LeadsAddress['filters'];
  /** The reader sees their own leads alone, so no row says with whom it is. */
  own: boolean;
  /** The companies' names while several are viewed. */
  companies: Readonly<Record<number, string>> | undefined;
  empty: ReactNode;
}) {
  const t = useTranslations('leadsList');
  const states = useTranslations('leads.state');
  const router = useRouter();
  const place = usePlace(companies);
  const pages = usePages(initial, (cursor) => listLeadRows({ view, ...filters, cursor }));
  const [giving, setGiving] = useState<LeadRowDto>();
  const buttons = useFocusTargets<string>();
  const { Part: AnsweredQuestion, ...question } = usePart(loadQuestion);

  const waits = (lead: LeadRowDto) =>
    lead.state === 'won' || lead.state === 'lost' ? (
      <StatusBadge tone={lead.state === 'won' ? 'success' : 'neutral'}>
        {states(lead.state)}
      </StatusBadge>
    ) : view === 'to_call' && lead.waitsFor === null ? (
      // Called before and given no time to call back: it stands in this view for its next call.
      <StatusBadge tone="neutral">{t('callAgain')}</StatusBadge>
    ) : (
      <WaitBadge wait={lead.waitsFor} own={own} />
    );
  const columns: PlainTableColumn<LeadRowDto>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (lead) => (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <Link
            href={leadPageHref(lead.entityId, lead.id)}
            className="max-md:min-h-6 font-semibold underline-offset-4 hover:underline"
          >
            {lead.customerName}
          </Link>
          <span className="text-text-muted text-body-dense font-normal first-letter:uppercase">
            {place(lead)}
          </span>
          {/* On a phone the row is these three lines and its button. */}
          <span className="font-normal @md:hidden">{waits(lead)}</span>
        </span>
      ),
    },
    { id: 'waits', header: t('columns.waits'), hideOnPhone: true, cell: waits },
    ...(own
      ? []
      : [
          {
            id: 'with',
            header: t('columns.with'),
            hideOnPhone: true,
            cell: (lead: LeadRowDto) =>
              lead.owner === null ? (
                <span className="text-danger font-medium">{t('nobody')}</span>
              ) : (
                (lead.owner.name ?? t('someone'))
              ),
          },
        ]),
    { id: 'stage', header: t('columns.stage'), hideOnPhone: true, cell: (lead) => lead.stageName },
    {
      id: 'since',
      header: t('columns.since'),
      align: 'end',
      numeric: true,
      hideOnPhone: true,
      cell: (lead) => <ShortTime value={lead.since} />,
    },
  ];

  const action = (lead: LeadRowDto) => {
    if (lead.mayGiveOut) {
      return (
        <Button
          ref={buttons.ref(lead.id)}
          variant="secondary"
          size="sm"
          aria-label={t('giveOutName', { name: lead.customerName })}
          onClick={(event) => {
            question.open([event.currentTarget], () => {
              setGiving(lead);
            });
          }}
        >
          {t('giveOut')}
        </Button>
      );
    }
    if (!lead.mayCall) return null;
    if (lead.callBlock !== null) {
      return (
        <span className="text-text-muted text-caption inline-block max-w-36 text-right whitespace-normal max-md:text-left">
          {t(`cannotCall.${lead.callBlock}`)}
        </span>
      );
    }
    return (
      <Button asChild variant="secondary" size="sm">
        <Link
          href={leadPageHref(lead.entityId, lead.id)}
          aria-label={t('callName', { name: lead.customerName })}
        >
          <CallingIcon aria-hidden />
          {t('call')}
        </Link>
      </Button>
    );
  };

  return (
    <SignalPlace>
      <div className="flex min-w-0 flex-col gap-4">
        {pages.items.length === 0 ? (
          empty
        ) : (
          <PlainTable
            caption={t('caption')}
            columns={columns}
            rows={pages.items}
            rowKey={(lead) => lead.id}
            {...(pages.items.some((lead) => lead.mayGiveOut || lead.mayCall)
              ? { actions: { label: t('columns.actions'), cell: action } }
              : {})}
          />
        )}
        <PartFailure
          failure={pages.failure}
          {...(pages.more === undefined ? {} : { onRetry: pages.more })}
        />
        {pages.items.length === 0 ? null : (
          <ListFoot
            shown={t('allShown', {
              count: pages.items.length,
              shown: formatCount(pages.items.length),
            })}
            moreLabel={t('showMore')}
            onMore={pages.more}
            pending={pages.pending}
          />
        )}
        {giving === undefined || AnsweredQuestion === undefined ? null : (
          <AnsweredQuestion
            key={giving.id}
            question="give"
            lead={{ ...giving, opportunityId: giving.id, stageId: '' }}
            stages={[]}
            // The row goes once the lead is given out; the page is where the keyboard then stands.
            returnFocusTo={() => [
              buttons.get(giving.id),
              document.querySelector<HTMLElement>('main'),
            ]}
            onCancel={() => {
              setGiving(undefined);
            }}
            onAnswered={() => {
              setGiving(undefined);
              router.refresh();
            }}
          />
        )}
      </div>
    </SignalPlace>
  );
}
