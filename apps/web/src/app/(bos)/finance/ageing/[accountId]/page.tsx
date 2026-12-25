import type { CustomerDuesDto, CustomerReachDto } from '@shakti/contracts';
import { Button, EmptyState, StatusBadge } from '@shakti/ui';
import { Facts } from '@shakti/ui/facts';
import { CustomersIcon, MessagesIcon, OrdersIcon } from '@shakti/ui/icons';
import type { MoreItem } from '@shakti/ui/more-menu';
import { NoticeBand } from '@shakti/ui/notice-band';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { WaitBand } from '@shakti/ui/wait-band';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readCustomerDues, readCustomerReach } from '../../../../../actions/collections';
import { BesideFacts } from '../../../../../components/finance/beside-facts';
import { CallButton } from '../../../../../components/finance/call-button';
import { Day, dayValues } from '../../../../../components/finance/day';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { PageMore } from '../../../../../components/shell/page-more';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { customerHref } from '../../../../../screens/customers';
import { formatCount, formatRupees } from '../../../../../screens/format';
import { visibleNav } from '../../../../../screens/menu-access';
import { messagesHref } from '../../../../../screens/messaging/links';
import { moneyCompany, recordId } from '../../../../../screens/money-company';
import { firstFailure } from '../../../../../screens/result';
import { orderHref } from '../../../../../screens/orders';
import { paymentsDueHref, paymentsDuePlace } from '../../../../../screens/payments-due';

export const dynamic = 'force-dynamic';

/** The orders More opens; the table holds them all. */
const ORDERS_UNDER_MORE = 5;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-ageing'),
    (await getTranslations('paymentsDue.customer'))('tabTitle'),
  );
}

/**
 * What one customer owes one company (`finance.read`): the orders with their payments due, the
 * reminders sent, and whether another will go or a person has to call. A customer none of whose
 * payments the person reads is not there. The address carries the list's place, for the way back.
 */
export default async function CustomerDuesPage({
  params,
  searchParams,
}: {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('finance-ageing'));
  const [{ accountId: asked }, query] = await Promise.all([params, searchParams]);
  const accountId = recordId(asked);
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const [t, list, dues, reach] = await Promise.all([
    getTranslations('paymentsDue.customer'),
    getTranslations('paymentsDue'),
    readCustomerDues({ entityId, accountId }),
    readCustomerReach({ entityId, accountIds: [accountId] }),
  ]);
  const back = {
    href: paymentsDueHref(company.param, paymentsDuePlace(query)),
    label: list('title'),
  };
  if (!dues.ok) {
    if (['account_missing', 'forbidden'].includes(dues.error)) notFound();
    return (
      <Page title={t('tabTitle')} back={back} width="detail">
        <ReadFailed
          title={t('failed')}
          failure={firstFailure(dues) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const { data } = dues;
  // A reader of their own or their team's orders reads a part of what the customer owes.
  const whole = screen.can('finance.read', 'entity');
  const name = data.name ?? list('hidden');
  const reached = reach.ok ? reach.data[0] : undefined;
  const open = new Set(visibleNav(screen.principal.permissions).map((item) => item.id));
  const kinds = await getTranslations('leads.accountType');
  // Where they are, with what kind of customer they are; the kind alone says too little here.
  const about =
    data.village === null
      ? null
      : `${[data.type === null ? null : kinds(data.type), data.village].filter((part) => part !== null).join(', ')}.`;
  const payments = data.orders.flatMap((order) =>
    order.payments.map((payment) => ({ ...payment, order })),
  );
  const more: MoreItem[] = [
    ...(open.has('customers') && data.name !== null
      ? [
          {
            id: 'customer',
            label: t('openCustomer'),
            icon: <CustomersIcon aria-hidden />,
            href: customerHref(accountId, entityId),
          },
        ]
      : []),
    ...(open.has('orders')
      ? data.orders.slice(0, ORDERS_UNDER_MORE).map((order) => ({
          id: order.id,
          label: t('openOrder', { order: order.soNo }),
          icon: <OrdersIcon aria-hidden />,
          href: orderHref(entityId, order.id),
        }))
      : []),
  ];
  const sellers = [...new Set(data.orders.map((o) => o.soldByName).filter((n) => n !== null))];

  return (
    <Page
      title={name}
      back={back}
      width="detail"
      badge={
        payments.length === 0 ? (
          <StatusBadge tone="success">{t('nothingOwed')}</StatusBadge>
        ) : data.daysLate > 0 ? (
          <StatusBadge tone="danger">
            {t('daysLate', { count: data.daysLate, shown: formatCount(data.daysLate) })}
          </StatusBadge>
        ) : (
          <StatusBadge tone="neutral">{list('notLate')}</StatusBadge>
        )
      }
      description={[
        payments.length === 0
          ? t(whole ? 'owesNothing' : 'owesNothingSeen', { company: company.name })
          : t(whole ? 'owes' : 'owesSeen', {
              owed: formatRupees(data.owed),
              company: company.name,
            }),
        about,
      ]
        .filter((part) => part !== null)
        .join(' ')}
      secondary={
        reached?.threadId == null ? null : (
          <Button asChild variant="secondary">
            <Link href={messagesHref(entityId, reached.threadId)}>
              <MessagesIcon aria-hidden />
              {t('message')}
            </Link>
          </Button>
        )
      }
      primary={
        reached?.phone == null ? null : <CallButton main e164={reached.phone.e164} name={name} />
      }
      more={more.length === 0 ? null : <PageMore label={t('more', { name })} items={more} />}
    >
      {payments.length === 0 ? null : (
        <RemindersBand data={data} noCall={reached?.noCall ?? null} />
      )}
      <BesideFacts
        label={t('facts.label')}
        facts={
          <Facts
            items={[
              {
                id: 'owes',
                label: t(whole ? 'facts.owes' : 'facts.owesSeen'),
                value: formatRupees(data.owed),
                numeric: true,
              },
              {
                id: 'oldest',
                label: t('facts.oldest'),
                value:
                  data.oldestDueOn === null
                    ? t('facts.none')
                    : data.daysLate > 0
                      ? t('facts.days', { count: data.daysLate, shown: formatCount(data.daysLate) })
                      : t.rich('facts.fellDue', dayValues(data.oldestDueOn)),
              },
              {
                id: 'sold',
                label: t('facts.soldBy'),
                value: sellers.length === 0 ? t('facts.notKnown') : sellers.join(', '),
              },
              { id: 'company', label: t('facts.company'), value: company.name },
            ]}
          />
        }
      >
        <Section title={t('payments.title')}>
          {payments.length === 0 ? (
            <EmptyState title={t('payments.none')} message={t('payments.noneNote')} />
          ) : (
            <PlainTable
              caption={t('payments.caption')}
              rows={payments}
              rowKey={(payment) => payment.id}
              columns={[
                {
                  id: 'order',
                  header: t('payments.order'),
                  primary: true,
                  cell: ({ order }) =>
                    open.has('orders') ? (
                      <Link
                        href={orderHref(entityId, order.id)}
                        className="font-semibold hover:underline"
                      >
                        {order.soNo}
                      </Link>
                    ) : (
                      <span className="font-semibold">{order.soNo}</span>
                    ),
                },
                {
                  id: 'payment',
                  header: t('payments.payment'),
                  cell: (payment) => (
                    <span className="flex flex-col">
                      {payment.label}
                      {payment.owed === payment.amount ? null : (
                        <span className="text-text-muted text-body-dense">
                          {t('payments.partPaid', { amount: formatRupees(payment.amount) })}
                        </span>
                      )}
                    </span>
                  ),
                },
                {
                  id: 'due',
                  header: t('payments.due'),
                  cell: (payment) => <Day value={payment.dueOn} />,
                },
                {
                  id: 'owed',
                  header: t('payments.owed'),
                  align: 'end',
                  numeric: true,
                  cell: (payment) => formatRupees(payment.owed),
                },
              ]}
              {...(payments.length > 1
                ? {
                    foot: {
                      label: t('payments.total'),
                      values: { owed: formatRupees(data.owed) },
                    },
                  }
                : {})}
            />
          )}
        </Section>
        <Reminders data={data} />
      </BesideFacts>
    </Page>
  );
}

/** Whether another reminder may go on WhatsApp, or only a person can ask now. */
async function RemindersBand({
  data,
  noCall,
}: {
  data: CustomerDuesDto;
  noCall: CustomerReachDto['noCall'];
}) {
  const t = await getTranslations('paymentsDue.customer.band');
  const [last] = data.reminders;
  const lastDay = Math.max(...data.reminderDays);
  const went =
    last === undefined
      ? t('noneWent')
      : t.rich('lastWent', { ...dayValues(last.remindedOn), count: last.daysAfterDue });
  return data.remindersOver ? (
    <WaitBand
      tone="others"
      title={t(last === undefined ? 'noneSent' : 'stopped')}
      detail={
        <>
          {last === undefined ? t('rule', { count: lastDay }) : went}{' '}
          {t(noCall === null ? 'callNext' : `noCall.${noCall}`)}
        </>
      }
    />
  ) : (
    <NoticeBand
      tone="plain"
      title={t('mayGo')}
      detail={
        <>
          {went} {t('rule', { count: lastDay })}
        </>
      }
    />
  );
}

/** The reminders sent for what is still owed, newest first. */
async function Reminders({ data }: { data: CustomerDuesDto }) {
  const t = await getTranslations('paymentsDue.customer.reminders');
  return (
    <Section title={t('title')} note={t('note')}>
      {data.reminders.length === 0 ? (
        <p className="text-text-muted">{t('none')}</p>
      ) : (
        <PlainTable
          caption={t('caption')}
          rows={data.reminders}
          rowKey={(reminder) => reminder.id}
          columns={[
            { id: 'day', header: t('day'), cell: (r) => <Day value={r.remindedOn} /> },
            {
              id: 'about',
              header: t('about'),
              primary: true,
              cell: (r) => (
                <span className="flex flex-col">
                  {t('when', { count: r.daysAfterDue, order: r.soNo })}
                  <span className="text-text-muted text-body-dense">
                    {r.withUpi ? t('withLink', { payment: r.label }) : r.label}
                  </span>
                </span>
              ),
            },
            {
              id: 'amount',
              header: t('amount'),
              align: 'end',
              numeric: true,
              cell: (r) => formatRupees(r.amountDue),
            },
          ]}
        />
      )}
    </Section>
  );
}
