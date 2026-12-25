'use client';

import type {
  DealerStandingPageDto,
  DealerStandingRowDto,
  ListDealerStandingsInput,
} from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { listDealerStandings, readDealerStanding } from '../../actions/dealer-credit';
import { dealerHref } from '../../screens/dealer-credit';
import { formatDate, formatRupees } from '../../screens/format';
import { RecordLink } from '../catalogue/record-link';
import { PagedRows } from '../sales-lists/paged-rows';
import { settle } from '../screens/settle';
import { CreditButton } from './credit-button';
import { StandingBadge, StandingWhy } from './standing';

const keyOf = (dealer: DealerStandingRowDto) => `${dealer.entityId}:${dealer.accountId}`;
const Quiet = ({ children }: { children: string }) => (
  <span className="text-text-muted text-body-dense block font-normal">{children}</span>
);

/**
 * The dealers of one view: how each stands and why, what they owe, their limit and what is left of
 * it. Dues that are entered by hand are entered here; everything else is on the dealer's page. A
 * dealer whose dues were just saved stays in the list, as they stand now, until it is opened again.
 */
export function DealerList({
  first,
  input,
  companies,
}: {
  first: DealerStandingPageDto;
  input: ListDealerStandingsInput;
  /** The names of the request's companies; a dealer's is said when there are several. */
  companies: Readonly<Record<number, string>>;
}) {
  const t = useTranslations('dealerCredit');
  const router = useRouter();
  const [saved, setSaved] = useState<Readonly<Record<string, DealerStandingRowDto>>>({});
  const several = Object.keys(companies).length > 1;

  async function reread(dealer: DealerStandingRowDto) {
    const { entityId, accountId } = dealer;
    // The counts of the views come with the page.
    router.refresh();
    const answer = await settle(() => readDealerStanding({ entityId, accountId }));
    if (answer.ok) setSaved((all) => ({ ...all, [keyOf(dealer)]: answer.data }));
  }

  const columns: PlainTableColumn<DealerStandingRowDto>[] = [
    {
      id: 'dealer',
      header: t('columns.dealer'),
      primary: true,
      cell: (d) => (
        <RecordLink
          href={dealerHref(d)}
          name={d.name}
          under={[d.town, several ? companies[d.entityId] : undefined]
            .filter((part) => part !== null && part !== undefined)
            .join(', ')}
        />
      ),
    },
    {
      id: 'stands',
      header: t('columns.stands'),
      phoneLabel: null,
      cell: (d) => (
        <>
          <StandingBadge dealer={d} />
          <StandingWhy dealer={d} />
        </>
      ),
    },
    {
      id: 'owes',
      header: t('columns.owes'),
      align: 'end',
      numeric: true,
      cell: (d) =>
        d.outstanding === null || d.asOf === null ? (
          <span className="text-text-muted">{t('from.none')}</span>
        ) : (
          <>
            {formatRupees(d.outstanding)}
            <Quiet>
              {t(d.fromTally ? 'from.tally' : 'from.hand', { date: formatDate(d.asOf) })}
            </Quiet>
          </>
        ),
    },
    {
      id: 'limit',
      header: t('columns.limit'),
      align: 'end',
      numeric: true,
      cell: (d) =>
        d.creditLimit === null ? (
          <span className="text-text-muted">{t('notSet')}</span>
        ) : (
          formatRupees(d.creditLimit)
        ),
    },
    {
      id: 'left',
      header: t('columns.left'),
      align: 'end',
      numeric: true,
      cell: (d) =>
        d.overBy !== null ? (
          <span className="text-danger font-semibold">
            {t('over', { amount: formatRupees(d.overBy) })}
          </span>
        ) : d.left === null ? (
          <span className="text-text-muted">{t('noLimit')}</span>
        ) : (
          <span className="font-semibold">{formatRupees(d.left)}</span>
        ),
    },
  ];
  return (
    <PagedRows<DealerStandingRowDto>
      first={first}
      more={(cursor) => listDealerStandings({ ...input, cursor })}
    >
      {(rows) =>
        rows.length === 0 ? (
          <EmptyState
            message={input.q === undefined ? t(`empty.${input.view ?? 'attention'}`) : t('noMatch')}
          />
        ) : (
          <PlainTable
            caption={t('caption')}
            columns={columns}
            rows={rows.map((row) => saved[keyOf(row)] ?? row)}
            rowKey={keyOf}
            actions={{
              label: t('columns.actions'),
              cell: (d) =>
                d.fromTally ? null : (
                  <CreditButton
                    kind="dues"
                    look="row"
                    dealer={d}
                    company={companies[d.entityId] ?? ''}
                    onSaved={() => void reread(d)}
                  />
                ),
            }}
          />
        )
      }
    </PagedRows>
  );
}
