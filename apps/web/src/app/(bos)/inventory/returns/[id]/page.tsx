import { hasGrant, type ReturnSheetDto } from '@shakti/contracts';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ActionResult } from '../../../../../actions/result';
import { readReturnedItemBins, readReturnWaiters } from '../../../../../actions/return-work';
import { readReturnSheet } from '../../../../../actions/returns';
import { DecideItems, type OpenItem } from '../../../../../components/returns/decide-item';
import {
  ReturnAnswers,
  ReturnBadge,
  ReturnBand,
  ReturnDecided,
  ReturnFactsAside,
  ReturnItems,
} from '../../../../../components/returns/return-record';
import {
  ReturnMore,
  ReturnPlace,
  ReturnTasks,
} from '../../../../../components/returns/return-tasks';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { withQuery } from '../../../../../screens/grown-list';
import { visibleNav } from '../../../../../screens/menu-access';
import { orderHref } from '../../../../../screens/orders';
import { firstFailure } from '../../../../../screens/result';
import {
  RETURN_ACTS,
  returnActions,
  RETURNS_PATH,
  undecided,
  usualBin,
} from '../../../../../screens/returns';
import { grantsIn } from '../../dispatch/read';
import { returnGrants, stockCompanies } from '../companies';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-returns'),
    (await getTranslations('returns'))('sheet.title'),
  );
}

/**
 * A return (docs/03-roadmap-appendix/phase3.md §9.1): whom it is from or for, the one thing it waits
 * for with its button, its items decided one at a time, and what was decided of each. Read in the
 * companies where the person reads stock, so the address names no company; one the person may not
 * read shows the not-found screen. `?act=` opens the question a button of the list asked for.
 */
export default async function ReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-returns'));
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  let result: ActionResult<ReturnSheetDto> | undefined;
  for (const entityId of Object.keys(stockCompanies(principal, access.entities)).map(Number)) {
    result = await readReturnSheet({ entityId, returnId: id });
    if (result.ok || result.error !== 'return_missing') break;
  }
  if (result === undefined || (!result.ok && result.error === 'return_missing')) notFound();
  const t = await getTranslations('returns');
  if (!result.ok) {
    return (
      <Page title={t('sheet.title')} back={{ href: RETURNS_PATH, label: t('title') }}>
        <ReadFailed
          title={t('record.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const ret = result.data;
  const { entityId } = ret;
  const grants = grantsIn(principal, access, entityId);
  const allowed = returnActions(ret, returnGrants(grants));
  const customer = ret.kind === 'customer';
  const openLines = ret.state === 'received' ? ret.lines.filter((l) => undecided(l) > 0) : [];
  // Neither the tip nor the bin a return's item usually stands in is needed to decide it: when one
  // cannot be read, the page goes without.
  const [waiters, ...balances] = allowed.dispose
    ? await Promise.all([
        readReturnWaiters({ entityId, returnId: ret.id }),
        ...openLines.map((line) =>
          readReturnedItemBins({ entityId, itemId: line.itemId, limit: 100 }),
        ),
      ])
    : [];
  const items: OpenItem[] = openLines.map((line, i) => {
    const held = balances[i];
    const waits =
      waiters?.ok === true
        ? waiters.data.items.find((item) => item.itemId === line.itemId)
        : undefined;
    return {
      line,
      usualBin: usualBin(ret.storageBins, held?.ok === true ? held.data.items : []),
      waits: waits === undefined ? undefined : { orders: waits.orders, qty: waits.qty },
    };
  });
  const orderPage = customer
    ? ret.salesOrderId !== null && hasGrant(grants, 'crm.account.read', 'own')
      ? orderHref(entityId, ret.salesOrderId)
      : undefined
    : ret.purchaseOrderId !== null && visibleNav(grants).some((page) => page.id === 'procurement')
      ? `/procurement/orders/${ret.purchaseOrderId}`
      : undefined;
  const party = customer ? ret.customerName : ret.vendorName;
  const act = (await searchParams).act;
  const start = RETURN_ACTS.find((each) => each === act && allowed[each]);
  const finished = ret.state !== 'draft' && ret.state !== 'received';
  const company = companyNames(access)[entityId] ?? '';

  return (
    <ReturnTasks
      ret={{
        id: ret.id,
        entityId,
        returnNo: ret.returnNo,
        kind: ret.kind,
        party: party ?? t('work.partyHidden'),
        lines: ret.lines,
        state: ret.state,
      }}
      start={start}
    >
      <Page
        title={party ?? t('record.number', { number: String(ret.returnNo) })}
        badge={<ReturnBadge ret={ret} />}
        description={t(`record.about.${ret.kind}`, { number: String(ret.returnNo), company })}
        back={{
          href: withQuery(RETURNS_PATH, { view: finished ? 'finished' : undefined }),
          label: t('title'),
        }}
        {...(allowed.cancel && orderPage !== undefined
          ? {
              secondary: (
                <Button asChild variant="secondary">
                  <Link href={orderPage}>
                    {customer ? t('record.openOrder') : t('record.openPurchaseOrder')}
                  </Link>
                </Button>
              ),
            }
          : {})}
        {...(allowed.cancel
          ? {
              more: <ReturnMore label={t('record.more', { number: String(ret.returnNo) })} />,
            }
          : {})}
      >
        <ReturnPlace label={t('record.waits')}>
          <ReturnBand ret={ret} allowed={allowed} />
        </ReturnPlace>
        <div className="grid min-w-0 gap-x-9 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,2fr)]">
          <div className="flex min-w-0 flex-col gap-8">
            {allowed.dispose ? (
              <DecideItems
                entityId={entityId}
                returnId={ret.id}
                items={items}
                all={ret.lines.length}
                bins={ret.storageBins}
              >
                <ReturnDecided lines={ret.lines} />
              </DecideItems>
            ) : (
              <>
                {ret.state === 'received' ? (
                  <ReturnItems title={t('decide.stillToDecide')} lines={openLines} />
                ) : null}
                {customer && (ret.state === 'received' || ret.state === 'closed') ? (
                  <ReturnDecided lines={ret.lines} />
                ) : (
                  <ReturnItems
                    title={t(
                      `record.items.${ret.state === 'sent' || ret.state === 'cancelled' ? ret.state : ret.kind}`,
                    )}
                    lines={ret.lines}
                  />
                )}
              </>
            )}
            <ReturnAnswers ret={ret} changes={allowed.answer} />
          </div>
          <ReturnFactsAside ret={ret} orderPage={orderPage} now={new Date()} />
        </div>
      </Page>
    </ReturnTasks>
  );
}
