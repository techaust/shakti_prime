import type { HomeWaitingKind, HomeWhoToAskRowDto } from '@shakti/contracts';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { homeDealersOver, homeWhoToAsk } from '../../actions/home-work';
import { dealerHref } from '../../screens/dealer-credit';
import { formatCount, formatDate } from '../../screens/format';
import { homeListHref, type HomeReach } from '../../screens/home-waiting';
import { addSummed } from '../../screens/home-work';
import { customerDuesHref, paymentsDuePlace } from '../../screens/payments-due';
import { firstFailure } from '../../screens/result';
import { FailedPart } from './home-part';
import { LINK } from './link';
import { readMoneyDay } from './reads';
import { ScreenLink } from './screen-link';
import { rupees } from './words';

// Accounts' own parts of Home (docs/runs/phase7/vs-home-work.md point 17): the sums beside what
// waits, who to ask for money first and the dealers over their limit. Payments come from Tally, so
// nothing here records one.

/** How many customers *Who to ask first* names over all the companies. */
const ROWS = 5;
const DEALERS = 3;

/**
 * What a line of Accounts comes to in rupees, in a sentence, and undefined for every other: a line
 * that also counts another role's records is not summed, since the sum would be of a part of them.
 */
export async function readSums(): Promise<
  (kind: HomeWaitingKind, count: number) => string | undefined
> {
  const days = await readMoneyDay();
  if (!days.ok || days.data.length === 0) return () => undefined;
  const t = await getTranslations('home.sums');
  const works = days.data.map((d) => d.work);
  const toCheck = addSummed(works.map((w) => w.claimsToCheck));
  const toPay = addSummed(works.map((w) => w.claimsToPay));
  const notes = addSummed(works.map((w) => w.creditNotes));
  const toGiveBack = addSummed(works.map((w) => w.toGiveBack));
  const receipts = addSummed(works.map((w) => w.receiptsUnmatched));
  const all = (sum: typeof toCheck, count: number) =>
    sum.count === count && count > 1 ? t('inAll', { amount: rupees(sum.total) }) : undefined;
  return (kind, count) => {
    if (kind === 'claims_to_check') return all(toCheck, count);
    if (kind === 'claims_to_pay') return all(toPay, count);
    if (kind === 'credit_notes_to_write') return all(notes, count);
    if (kind === 'money_to_give_back') return all(toGiveBack, count);
    // A purchase in Tally has no order either and is no money coming in: only receipts are summed.
    if (kind === 'tally_records_unmatched' && receipts.count > 0) {
      return t('receipts', { count: receipts.count, amount: rupees(receipts.total) });
    }
    return undefined;
  };
}

/** The customers whose money has been past its date longest. */
export async function WhoToAsk({ reach }: { reach: HomeReach }) {
  const asked = await homeWhoToAsk();
  if (!asked.ok) return <FailedPart part="whoToAsk" failure={firstFailure(asked)} />;
  // With nothing past its date *Money to come in* says so, once.
  if (asked.data.every((a) => a.rows.length === 0)) return null;
  const t = await getTranslations('home.ask');
  const say = await getTranslations('home.waiting');
  const customers = asked.data.reduce((n, a) => n + a.customers, 0);
  const rows = asked.data
    .flatMap((a) => a.rows.map((r) => ({ ...r, entityId: a.entityId })))
    .sort((a, b) => b.daysLate - a.daysLate)
    .slice(0, ROWS);
  const about = (r: HomeWhoToAskRowDto) =>
    r.order === null
      ? t('orders', { count: r.orders, date: formatDate(r.oldestDueOn) })
      : t('order', { number: r.order.soNo, date: formatDate(r.oldestDueOn) });
  return (
    <Section
      title={t('title')}
      {...(customers > rows.length
        ? {
            link: (
              <Link href={homeListHref('customers_past_due', { figureOf: 'accounts' })}>
                {t('link', { count: formatCount(customers) })}
              </Link>
            ),
          }
        : {})}
    >
      <PlainTable
        caption={t('caption')}
        rows={rows}
        rowKey={(r) => `${String(r.entityId)}/${r.accountId}`}
        columns={[
          {
            id: 'customer',
            header: t('customer'),
            primary: true,
            cell: (r) => (
              <ScreenLink
                opens={reach.opens(r.entityId, 'finance-ageing')}
                href={customerDuesHref(String(r.entityId), r.accountId, paymentsDuePlace({}))}
                className={LINK}
              >
                {r.name ?? say('customer')}
              </ScreenLink>
            ),
          },
          { id: 'about', header: t('about'), phoneLabel: null, cell: about },
          {
            id: 'late',
            header: t('late'),
            align: 'end',
            numeric: true,
            phonePlace: 'line',
            cell: (r) => t('days', { count: r.daysLate }),
          },
          {
            id: 'reminder',
            header: t('reminder'),
            align: 'end',
            numeric: true,
            phonePlace: 'line',
            cell: (r) => (r.lastReminderOn === null ? t('never') : formatDate(r.lastReminderOn)),
          },
          {
            id: 'owes',
            header: t('owes'),
            align: 'end',
            numeric: true,
            phonePlace: 'end',
            cell: (r) => rupees(r.owed),
          },
        ]}
      />
    </Section>
  );
}

/** The dealers over their limit, the furthest over of every company first. */
export async function DealersOver({ reach }: { reach: HomeReach }) {
  const over = await homeDealersOver();
  if (!over.ok) return <FailedPart part="dealers" failure={firstFailure(over)} />;
  const count = over.data.reduce((n, o) => n + o.count, 0);
  if (count === 0) return null;
  const t = await getTranslations('home.dealers');
  const rows = over.data
    .flatMap((o) => o.rows.map((r) => ({ ...r, entityId: o.entityId })))
    .sort((a, b) => Number(b.overBy) - Number(a.overBy))
    .slice(0, DEALERS);
  return (
    <Section
      title={t('title')}
      link={
        <Link href={homeListHref('dealers_over_limit', { figureOf: 'accounts' })}>
          {t('link', { count: formatCount(count) })}
        </Link>
      }
    >
      <PlainTable
        caption={t('title')}
        rows={rows}
        rowKey={(r) => `${String(r.entityId)}/${r.id}`}
        columns={[
          {
            id: 'dealer',
            header: t('dealer'),
            primary: true,
            cell: (r) => (
              <ScreenLink
                opens={reach.opens(r.entityId, 'dealer-credit')}
                href={dealerHref({ entityId: r.entityId, accountId: r.id })}
                className={LINK}
              >
                {r.name}
              </ScreenLink>
            ),
          },
          {
            id: 'limit',
            header: t('limit'),
            align: 'end',
            numeric: true,
            phonePlace: 'line',
            cell: (r) => (r.creditLimit === null ? t('noLimit') : rupees(r.creditLimit)),
          },
          {
            id: 'owes',
            header: t('owes'),
            align: 'end',
            numeric: true,
            phonePlace: 'end',
            cell: (r) => (r.amount === null ? '' : rupees(r.amount)),
          },
        ]}
      />
    </Section>
  );
}
