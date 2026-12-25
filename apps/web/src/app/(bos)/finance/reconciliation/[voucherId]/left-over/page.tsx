import { hasGrant } from '@shakti/contracts';
import { Button, EmptyState } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readReceiptRest } from '../../../../../../actions/reconciliation';
import { LeftOverOrders } from '../../../../../../components/finance/left-over-orders';
import { ListPlace } from '../../../../../../components/finance/list-place';
import { recordWords } from '../../../../../../components/finance/tally-record';
import { ReadFailed } from '../../../../../../components/screens/read-failed';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { formatDate, formatRupees } from '../../../../../../screens/format';
import { visibleNav } from '../../../../../../screens/menu-access';
import { moneyCompany, recordId } from '../../../../../../screens/money-company';
import { isOfAnotherCompany } from '../../../../../../screens/other-company';
import { firstFailure } from '../../../../../../screens/result';
import { leftOverHref, recordsHref } from '../../../../../../screens/tally-work';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('reconciliation'),
    (await getTranslations('moneyBack'))('use.title'),
  );
}

/**
 * Use what one receipt left over for another open order of the same customer
 * (`finance.recon.link_rest`): the orders that still owe something, the oldest first. A person
 * chooses, since nothing says by itself which order the money was meant for.
 */
export default async function LeftOverPage({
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
  if (!hasGrant(screen.principal.permissions, 'finance.payment.write', 'entity')) notFound();
  const [t, work, rest] = await Promise.all([
    getTranslations('moneyBack'),
    getTranslations('tallyWork'),
    readReceiptRest({ entityId, voucherId }),
  ]);
  const list = recordsHref(company.param, 'give-back');
  const back = { href: list, label: t('caption') };
  if (!rest.ok) {
    if (rest.error === 'forbidden') notFound();
    if (await isOfAnotherCompany(leftOverHref(company.param, voucherId), entityId)) notFound();
    return (
      <Page title={t('use.title')} back={back} width="detail">
        {rest.error === 'receipt_rest_missing' ? (
          <EmptyState
            title={t('use.gone')}
            message={t('use.goneNote')}
            action={
              <Button asChild variant="secondary">
                <Link href={recordsHref(company.param, 'matched')}>{work('find.seeMatched')}</Link>
              </Button>
            }
          />
        ) : (
          <ReadFailed
            title={work('find.failed')}
            failure={firstFailure(rest) ?? { error: 'internal', attempt: 0 }}
          />
        )}
      </Page>
    );
  }
  const { nameOf } = await recordWords();
  const receipt = rest.data;
  const record = nameOf({ type: 'receipt', voucherNo: receipt.voucherNo });
  return (
    <Page
      title={t('use.title')}
      description={t('use.about', {
        record,
        day: formatDate(receipt.voucherDate),
        order: receipt.soNo,
        customer: receipt.customerName ?? work('customerHidden'),
        left: formatRupees(receipt.left),
      })}
      back={back}
      width="detail"
    >
      <ListPlace label={t('use.orders')}>
        {receipt.orders.length === 0 ? (
          <EmptyState title={t('use.none')} message={t('use.noneNote')} />
        ) : (
          <LeftOverOrders
            receipt={receipt}
            entityId={entityId}
            record={record}
            opensOrders={visibleNav(screen.principal.permissions).some((i) => i.id === 'orders')}
            back={list}
          />
        )}
        {receipt.more ? <p className="text-text-muted">{t('use.more')}</p> : null}
      </ListPlace>
    </Page>
  );
}
