'use client';

import type { CustomerPageDto, CustomerRowDto, CustomerView } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import { CallIcon } from '@shakti/ui/icons';
import { PlainTable, type PlainTableColumn } from '@shakti/ui/plain-table';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { listCustomers } from '../../actions/crm';
import { listCustomersWithWork } from '../../actions/customers';
import { customerHref } from '../../screens/customers';
import { CUSTOMERS_PAGE, type customersAddress } from '../../screens/customers-list';
import { formatCount } from '../../screens/format-count';
import { leadPageHref } from '../../screens/lead-page';
import { PartFailure, SignalPlace } from '../calling/signal';
import { ListFoot } from '../screens/list-foot';
import { ShownOf, type ViewTotal } from '../screens/shown-of';
import { usePages } from '../screens/use-pages';
import { SinceDay } from '../screens/since-day';
import { WorkBadge } from './work-badge';

/**
 * One view of the customers list (docs/runs/phase7/vs-customers.md, point 12): who, with their
 * number's last digits, the most pressing thing that is open, who looks after them, the last contact, and Call, which opens the
 * lead the call is logged on. A number that may not be called has no button, and the row says why.
 */
export function CustomersList({
  initial,
  view,
  filters,
  companies,
  total,
  empty,
}: {
  initial: CustomerPageDto;
  view: Exclude<CustomerView, 'may_be_same'>;
  filters: ReturnType<typeof customersAddress>['filters'];
  /** The companies' names while several are viewed: a customer of two is a row of each. */
  companies: Readonly<Record<number, string>> | undefined;
  /** How many the view holds, once it is counted. */
  total: Promise<ViewTotal>;
  empty: ReactNode;
}) {
  const t = useTranslations('customersList');
  const work = useTranslations('customerWork');
  const kinds = useTranslations('leads.accountType');
  const leads = useTranslations('leadsList');
  const pages = usePages(initial, (cursor) => {
    const input = { ...filters, limit: CUSTOMERS_PAGE, cursor };
    if (view === 'with_work') return listCustomersWithWork(input);
    return listCustomers(view === 'dealers' ? { ...input, type: 'dealer' } : input);
  });

  const open = (row: CustomerRowDto) =>
    row.open === null ? (
      <span className="text-text-muted text-body-dense">{work('nothing')}</span>
    ) : (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <WorkBadge work={row.open} />
        {row.openCount > 1 ? (
          <span className="text-text-muted text-caption">
            {work('andMore', { count: row.openCount - 1 })}
          </span>
        ) : null}
      </span>
    );
  const columns: PlainTableColumn<CustomerRowDto>[] = [
    {
      id: 'customer',
      header: t('columns.customer'),
      primary: true,
      cell: (row) => (
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <span className="flex max-w-full flex-wrap items-baseline gap-x-2">
            <Link
              href={customerHref(row.accountId, row.entityId)}
              className="font-semibold underline-offset-4 hover:underline max-md:-my-3 max-md:py-3"
            >
              {row.name}
            </Link>
            {/* What the caller reads out before the call, and what tells two of one name apart. */}
            {row.phoneLast4 === null ? null : (
              <span className="text-text-muted text-body-dense font-normal whitespace-nowrap tabular-nums">
                {leads('endsIn', { digits: row.phoneLast4 })}
              </span>
            )}
          </span>
          <span className="text-text-muted text-body-dense font-normal">
            {[kinds(row.type), row.village, companies?.[row.entityId]]
              .filter((part) => part !== null && part !== undefined && part !== '')
              .join(', ')}
          </span>
        </span>
      ),
    },
    // On a phone the row is who and where, and this, with its button beside them.
    { id: 'open', header: t('columns.open'), phonePlace: 'line', phoneLabel: null, cell: open },
    {
      id: 'with',
      header: t('columns.with'),
      hideOnPhone: true,
      cell: (row) => row.ownerName ?? <span className="text-text-muted">{t('nobody')}</span>,
    },
    {
      id: 'last',
      header: t('columns.last'),
      align: 'end',
      numeric: true,
      hideOnPhone: true,
      cell: (row) =>
        row.lastContact === null ? (
          <span className="text-text-muted">{t('noContact')}</span>
        ) : (
          <SinceDay value={row.lastContact.at} />
        ),
    },
  ];

  const action = (row: CustomerRowDto) => {
    if (row.callLeadId === null) return null;
    if (row.callBlock !== null) {
      return (
        <span className="text-text-muted text-caption inline-block max-w-36 text-right whitespace-normal max-md:text-left">
          {leads(`cannotCall.${row.callBlock}`)}
        </span>
      );
    }
    return (
      <Button asChild variant="secondary" size="sm">
        <Link
          href={leadPageHref(row.entityId, row.callLeadId)}
          aria-label={leads('callName', { name: row.name })}
        >
          <CallIcon aria-hidden />
          {leads('call')}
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
            rowKey={(row) => row.id}
            {...(pages.items.some((row) => row.callLeadId !== null)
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
            soFar={<ShownOf shown={pages.items.length} total={total} />}
            moreLabel={t('showMore')}
            onMore={pages.more}
            pending={pages.pending}
          />
        )}
      </div>
    </SignalPlace>
  );
}
