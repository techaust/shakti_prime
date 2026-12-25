import type { ReconVoucherDto } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isOfAnotherCompany } from '../../../../../screens/other-company';
import { readReconVoucher, searchReconOrders } from '../../../../../actions/reconciliation';
import { ListPlace } from '../../../../../components/finance/list-place';
import {
  candidateToChoose,
  OrdersToChoose,
  orderToChoose,
} from '../../../../../components/finance/orders-to-choose';
import { recordLine } from '../../../../../components/finance/tally-record';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { ListFilters } from '../../../../../components/shell/list-filters';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';
import { visibleNav } from '../../../../../screens/menu-access';
import { moneyCompany, oneParam, recordId } from '../../../../../screens/money-company';
import { findOrderHref, recordsHref } from '../../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

/** The fewest letters the search takes (`SearchTextSchema`). */
const SEARCH_LEAST = 2;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('reconciliation'),
    (await getTranslations('tallyWork'))('find.title'),
  );
}

/**
 * Find the order for one record from Tally that waits to be matched (`finance.recon.write`): the
 * orders it could be of, those that owe about its sum, and a search among all that are open by the
 * customer or by the number. A record matched meanwhile is not there any more.
 */
export default async function FindOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ voucherId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const screen = await screenAccess(navRequires('reconciliation'));
  const [{ voucherId: asked }, query] = await Promise.all([params, searchParams]);
  const voucherId = recordId(asked);
  const company = moneyCompany(screen, query.company);
  const { entityId } = company;
  const text = oneParam(query.q);
  const q = text !== undefined && text.length >= SEARCH_LEAST ? text : undefined;
  const [t, record] = await Promise.all([
    getTranslations('tallyWork'),
    readReconVoucher({ entityId, voucherId }),
  ]);
  // A credit note may be of an order closed or cancelled since, where one is still to be written.
  const creditNote = record.ok && record.data.voucher.type === 'credit_note';
  const found =
    q === undefined || !record.ok
      ? undefined
      : await searchReconOrders({ entityId, q, creditNote });
  const list = recordsHref(company.param);
  const back = { href: list, label: t('title') };
  if (!record.ok) {
    if (record.error === 'forbidden') notFound();
    const here = findOrderHref(company.param, voucherId);
    if (await isOfAnotherCompany(here, entityId)) notFound();
    return (
      <Page title={t('find.title')} back={back} width="detail">
        {record.error === 'reconciliation_voucher_missing' ? (
          <EmptyState
            title={t('find.gone')}
            message={t('find.goneNote')}
            action={
              <Button asChild variant="secondary">
                <Link href={recordsHref(company.param, 'matched')}>{t('find.seeMatched')}</Link>
              </Button>
            }
          />
        ) : (
          <ReadFailed
            title={t('find.failed')}
            failure={firstFailure(record) ?? { error: 'internal', attempt: 0 }}
          />
        )}
      </Page>
    );
  }
  const { voucher } = record.data;
  const closed = voucher.restricted || voucher.state === 'tombstoned';
  const opensOrders = visibleNav(screen.principal.permissions).some((item) => item.id === 'orders');
  const failure = found === undefined ? undefined : firstFailure(found);
  return (
    <Page
      title={t('find.title')}
      description={await recordLine(voucher)}
      back={back}
      width="detail"
    >
      {closed ? (
        <NoticeBand
          tone="plain"
          title={t(voucher.restricted ? 'toMatch.purchase' : 'toMatch.removed')}
          detail={t(voucher.restricted ? 'find.purchaseNote' : 'toMatch.removedNote')}
        />
      ) : (
        <>
          <ListFilters
            label={t('find.searchLabel')}
            search={{ param: 'q', label: t('find.searchBy'), least: SEARCH_LEAST }}
            filters={[]}
          />
          {failure === undefined ? null : (
            <ReadFailed title={t('find.searchFailed')} failure={failure} />
          )}
          <ListPlace label={t('find.lists')}>
            {q === undefined ? (
              <Suggested data={record.data} opensOrders={opensOrders} back={list} />
            ) : found?.ok !== true ? null : found.data.items.length === 0 ? (
              <EmptyState
                title={t('find.nothing', { text: q })}
                message={t(creditNote ? 'find.nothingNoteCredit' : 'find.nothingNote', {
                  company: company.name,
                })}
                action={
                  <Button asChild variant="secondary">
                    <Link href={findOrderHref(company.param, voucherId)}>
                      {t('find.clearSearch')}
                    </Link>
                  </Button>
                }
              />
            ) : (
              <Section
                title={t('find.found')}
                {...(found.data.more ? { note: t('find.more') } : {})}
              >
                <OrdersToChoose
                  caption={t('find.found')}
                  voucher={voucher}
                  orders={found.data.items.map(orderToChoose)}
                  opensOrders={opensOrders}
                  back={list}
                />
              </Section>
            )}
          </ListPlace>
        </>
      )}
    </Page>
  );
}

/** Before anything is searched for: the orders the record names or fits, then those that owe about its sum. */
async function Suggested({
  data: { voucher, near },
  opensOrders,
  back,
}: {
  data: ReconVoucherDto;
  opensOrders: boolean;
  back: Route;
}) {
  const t = await getTranslations('tallyWork.find');
  const named = new Set(voucher.candidates.map((c) => c.orderId));
  const others = near.filter((order) => !named.has(order.orderId));
  if (named.size === 0 && others.length === 0) {
    return <EmptyState title={t('noneNear')} message={t('noneNearNote')} />;
  }
  return (
    <>
      {named.size === 0 ? null : (
        <Section title={t('suggested')}>
          <OrdersToChoose
            caption={t('suggested')}
            voucher={voucher}
            orders={voucher.candidates.map(candidateToChoose)}
            opensOrders={opensOrders}
            back={back}
          />
        </Section>
      )}
      {others.length === 0 ? null : (
        <Section title={t('near')}>
          <OrdersToChoose
            caption={t('near')}
            voucher={voucher}
            orders={others.map(orderToChoose)}
            opensOrders={opensOrders}
            back={back}
          />
        </Section>
      )}
    </>
  );
}
