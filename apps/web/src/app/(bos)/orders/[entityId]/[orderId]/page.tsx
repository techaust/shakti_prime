import {
  hasGrant,
  type DealerOrderCreditDto,
  type ExtendAuthority,
  type OrderContactDto,
  type OrderDispatchesDto,
  type OrderLineWithoutPricesDto,
  type OrderPaidDto,
  type OrderViewSizesDto,
  type Principal,
  type SalesOrderDto,
} from '@shakti/contracts';
import { seesOrdersWithoutPrices } from '@shakti/domain';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getOrderReminders } from '../../../../../actions/collections';
import { listOrderDispatches } from '../../../../../actions/dispatch';
import { readOrderDispatchGates } from '../../../../../actions/dispatch-gates';
import { getOrderPayments } from '../../../../../actions/finance';
import { listHubs } from '../../../../../actions/inventory';
import { getOrderLoans } from '../../../../../actions/loans';
import {
  dealerOrderCredit,
  getOrder,
  getOrderWithoutPrices,
  orderContact,
  orderHistory,
  orderHistoryWithoutPrices,
  orderPaid,
  orderPapers,
  orderViewSizes,
  orderWait,
} from '../../../../../actions/orders';
import { orderProject } from '../../../../../actions/projects';
import { getLineAvailability, listReservations } from '../../../../../actions/reservations';
import type { ActionResult } from '../../../../../actions/result';
import { readSoldProjects, readSoldWarranty } from '../../../../../actions/sold';
import { listSurplusSuggestions } from '../../../../../actions/returns';
import { OrderDispatchChecks } from '../../../../../components/dispatch/dispatch-gates';
import { OrderDispatches } from '../../../../../components/dispatch/order-dispatches';
import { OrderRemindersPanel } from '../../../../../components/finance/order-reminders-panel';
import { LoanLink } from '../../../../../components/orders/loan-link';
import { OrderAside } from '../../../../../components/orders/order-aside';
import { OrderHistory } from '../../../../../components/orders/order-history';
import {
  ItemsToPack,
  LinesWithTotals,
  OrderLoanPanel,
  OrderPapers,
  OrderPaymentsPanel,
  ReservationsPanel,
  StartProject,
} from '../../../../../components/orders/order-parts';
import { OrderScreen } from '../../../../../components/orders/order-screen';
import { OrderTabs } from '../../../../../components/orders/order-tabs';
import { OrderWithoutPricesScreen } from '../../../../../components/orders/order-without-prices-screen';
import { OrderReturns } from '../../../../../components/returns/order-returns';
import { ListFailed } from '../../../../../components/sales-lists/list-failed';
import { Page } from '../../../../../components/shell/page';
import { SoldProjects } from '../../../../../components/sold/sold-projects';
import { SoldWarranty } from '../../../../../components/sold/sold-warranty';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import {
  openOrderView,
  stillSending,
  type OrderPageView,
} from '../../../../../screens/order-record';
import { istDate } from '../../../../../screens/inventory';
import { projectHref } from '../../../../../screens/projects';
import { firstFailure } from '../../../../../screens/result';
import { one, type AddressParams } from '../../../../../screens/sales-lists';

export const dynamic = 'force-dynamic';

/** The grant a person extends a hold with: the Inventory Manager's, else the General Manager's. */
function extendAuthorityOf(principal: Principal): ExtendAuthority | null {
  if (hasGrant(principal.permissions, 'inventory.stock.adjust', 'entity')) return 'stock';
  if (hasGrant(principal.permissions, 'sales.order.cancel', 'entity')) return 'order';
  return null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface Params {
  entityId: string;
  orderId: string;
}

interface OrderRef {
  entityId: number;
  orderId: string;
}

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('orders'), (await getTranslations('orders'))('list.title'));
}

/** What the reader may do beside the order itself, by their grants in its company. */
function reachOf(principal: Principal) {
  const holds = (key: Parameters<typeof hasGrant>[1], scope: 'own' | 'entity') =>
    hasGrant(principal.permissions, key, scope);
  return {
    readsStock: holds('inventory.stock.read', 'entity'),
    canAdjust: holds('inventory.stock.adjust', 'entity'),
    sendsGoods: holds('inventory.dispatch.write', 'entity'),
    readsPayments: holds('finance.read', 'own'),
    recordsPayments: holds('finance.payment.write', 'entity'),
    extendAuthority: extendAuthorityOf(principal),
  };
}
type Reach = ReturnType<typeof reachOf>;

/**
 * One order (docs/03-roadmap-appendix/phase1.md §8.3): whose it is, the one thing it waits for, and
 * its views in the address (`?view=`), of which only the open one is read: its items with their
 * stock, its dispatches and returns, its payments with the customer's loan, its papers and what
 * happened. Whoever sends the goods and may not read the order in full gets it without its prices.
 * An order the caller may not read, or an address that names none, shows the not-found screen.
 */
export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<AddressParams>;
}) {
  const { access, principal } = await screenAccess(navRequires('orders'));
  const { entityId: rawEntityId, orderId } = await params;
  const entityId = Number(rawEntityId);
  if (!Number.isInteger(entityId) || entityId < 1 || entityId > 32_767 || !UUID.test(orderId)) {
    notFound();
  }
  const ref: OrderRef = { entityId, orderId };
  const query = await searchParams;
  const reach = reachOf(principal);
  // Whoever sees orders without their prices is told what one waits for with its own form.
  const priceless = seesOrdersWithoutPrices(principal);
  const sizesRead = orderViewSizes(ref);
  const [order, withoutPrices, known] = await Promise.all([
    getOrder(ref),
    priceless ? getOrderWithoutPrices(ref) : undefined,
    priceless ? undefined : orderWait(ref),
  ]);
  const hidden = !order.ok && ['order_missing', 'forbidden'].includes(order.error);
  const company = companyNames(access)[entityId] ?? '';

  if (hidden) {
    if (withoutPrices === undefined) notFound();
    if (withoutPrices.ok) {
      const { data } = withoutPrices;
      const views = viewsOf(data.state, reach, { money: false, draftLoan: false });
      const open = openOrderView(query, views);
      return (
        <OrderWithoutPricesScreen
          key={`${orderId}:${data.state}`}
          order={data}
          company={company}
          onDispatchView={open === 'dispatch'}
          tabs={
            <OrderTabs
              {...ref}
              views={views}
              open={open}
              counts={countsOf(data, await sizesRead)}
            />
          }
        >
          {open === 'dispatch' ? (
            <DispatchView order={ref} state={data.state} lines={data.lines} reach={reach} />
          ) : open === 'history' ? (
            <HistoryView read={orderHistoryWithoutPrices(ref)} />
          ) : (
            <ItemsView
              order={ref}
              state={data.state}
              reach={reach}
              draw={(availability) => (
                <ItemsToPack lines={data.lines} availability={availability} />
              )}
            />
          )}
        </OrderWithoutPricesScreen>
      );
    }
    if (['order_missing', 'forbidden'].includes(withoutPrices.error)) notFound();
  }
  if (!order.ok) {
    const failed = withoutPrices !== undefined && hidden ? withoutPrices : order;
    const t = await getTranslations('orders');
    return (
      <Page
        title={t('list.title')}
        width="detail"
        back={{ href: '/orders', label: t('list.title') }}
      >
        <ListFailed
          title={t('page.failedTitle')}
          detail={t('page.failedDetail')}
          failure={firstFailure(failed)}
        />
      </Page>
    );
  }

  const { data } = order;
  const waits = known ?? (await orderWait(ref));
  const draft = data.state === 'draft';
  const [draftLoans, paid, credit, project, contact, sizes] = await Promise.all([
    // A draft has no payments yet; it may have the customer's loan.
    draft ? getOrderLoans(ref) : undefined,
    reach.readsPayments && !draft ? orderPaid(ref) : undefined,
    draft && data.accountType === 'dealer'
      ? dealerOrderCredit({ entityId, accountId: data.accountId, orderId })
      : undefined,
    projectOf(principal, ref, data),
    orderContact(ref),
    sizesRead,
  ]);
  const hasLoan = draftLoans?.ok === true && draftLoans.data.loans.length > 0;
  // A draft with no loan has no Payments view, but a person may start one: from More, by its address.
  const startsLoan = draftLoans?.ok === true && !hasLoan && draftLoans.data.canWrite;
  const views = viewsOf(data.state, reach, {
    money: true,
    draftLoan: hasLoan || (startsLoan && one(query, 'view') === 'payments'),
  });
  const open = openOrderView(query, views);
  return (
    <OrderScreen
      // One screen for as long as the order is open: it follows each reading, and says what moved.
      key={orderId}
      initial={data}
      company={company}
      wait={waits.ok && waits.data.known ? waits.data.wait : undefined}
      credit={answered<DealerOrderCreditDto | null>(credit) ?? null}
      recordsPayments={reach.recordsPayments}
      sendsGoods={reach.sendsGoods}
      openView={open}
      startsLoan={startsLoan && open !== 'payments'}
      project={project}
      tabs={<OrderTabs {...ref} views={views} open={open} counts={countsOf(data, sizes)} />}
      aside={
        <OrderAside
          order={data}
          contact={answered<OrderContactDto>(contact) ?? null}
          paid={answered<OrderPaidDto>(paid)}
          credit={answered<DealerOrderCreditDto | null>(credit) ?? null}
        />
      }
    >
      <LoanLink {...ref} />
      {open === 'dispatch' ? (
        <DispatchView order={ref} state={data.state} lines={data.lines} reach={reach} />
      ) : open === 'payments' ? (
        <PaymentsView order={ref} reach={reach} />
      ) : open === 'papers' ? (
        <PapersView order={ref} />
      ) : open === 'history' ? (
        <HistoryView read={orderHistory(ref)} />
      ) : (
        <>
          <ItemsView
            order={ref}
            state={data.state}
            reach={reach}
            draw={(availability) => <Lines order={data} availability={availability} />}
          />
          {draft ? null : <SoldParts order={ref} principal={principal} />}
        </>
      )}
    </OrderScreen>
  );
}

/**
 * How the order's project stands and the warranty of its goods, for whoever sold it
 * (docs/runs/phase7/fu-seller-sees.md). Who reads every project has the project's own link, and who
 * handles the claims has their page.
 */
async function SoldParts({ order, principal }: { order: OrderRef; principal: Principal }) {
  const { permissions } = principal;
  const [projects, warranty] = await Promise.all([
    hasGrant(permissions, 'projects.sold.read', 'own') &&
    !hasGrant(permissions, 'projects.read', 'entity')
      ? readSoldProjects(order)
      : undefined,
    hasGrant(permissions, 'inventory.warranty.raise', 'own') &&
    !hasGrant(permissions, 'inventory.warranty.write', 'entity')
      ? readSoldWarranty(order)
      : undefined,
  ]);
  return (
    <>
      {projects === undefined ? null : (
        <SoldProjects entityId={order.entityId} answer={projects} showOrder={false} />
      )}
      {warranty === undefined ? null : (
        <SoldWarranty entityId={order.entityId} answer={warranty} showOrder={false} />
      )}
    </>
  );
}

const answered = <T,>(result: ActionResult<T> | undefined): T | undefined =>
  result?.ok === true ? result.data : undefined;

/** What stands behind each view, where it could be counted: the tab's name alone says no less. */
function countsOf(
  order: { lines: readonly unknown[] },
  sizes: ActionResult<OrderViewSizesDto>,
): Partial<Record<OrderPageView, number>> {
  const counted = sizes.ok ? sizes.data : undefined;
  return {
    items: order.lines.length,
    ...(counted?.dispatch == null ? {} : { dispatch: counted.dispatch }),
    ...(counted?.payments == null ? {} : { payments: counted.payments }),
    ...(counted === undefined ? {} : { papers: counted.papers }),
  };
}

/** The views this order has for this reader: a draft has nothing to send and nothing to pay yet. */
function viewsOf(
  state: SalesOrderDto['state'],
  reach: Reach,
  { money, draftLoan }: { money: boolean; draftLoan: boolean },
): OrderPageView[] {
  const draft = state === 'draft';
  return [
    'items',
    ...(!draft && (reach.readsStock || reach.sendsGoods) ? (['dispatch'] as const) : []),
    ...(money && (!draft || draftLoan) ? (['payments'] as const) : []),
    ...(money ? (['papers'] as const) : []),
    'history',
  ];
}

/** J1: the order's project, or Start project for a manager when a confirmed order has none. */
async function projectOf(
  principal: Principal,
  { entityId, orderId }: OrderRef,
  order: SalesOrderDto,
): Promise<ReactNode> {
  if (!hasGrant(principal.permissions, 'projects.read', 'own')) return null;
  const project = await orderProject({ entityId, orderId });
  if (!project.ok) return null;
  if (project.data !== null) {
    const words = await getTranslations('projects.order');
    return (
      <Button asChild variant="secondary">
        <Link href={projectHref(entityId, project.data.id)}>
          {words('link', { projectNo: project.data.projectNo })}
        </Link>
      </Button>
    );
  }
  return !['draft', 'cancelled'].includes(order.state) &&
    hasGrant(principal.permissions, 'projects.write', 'entity') ? (
    <StartProject entityId={entityId} orderId={orderId} soNo={order.soNo} />
  ) : null;
}

type Availability = Extract<Awaited<ReturnType<typeof getLineAvailability>>, { ok: true }>['data'];

/** The items with their stock, and under them the stock held for them, for a reader of stock. */
async function ItemsView({
  order,
  state,
  reach,
  draw,
}: {
  order: OrderRef;
  state: SalesOrderDto['state'];
  reach: Reach;
  draw: (availability: Availability | undefined) => ReactNode;
}) {
  const holds = reach.readsStock && state !== 'draft' && state !== 'cancelled';
  const [availability, reservations, hubs] = await Promise.all([
    // A cancelled order asks for no stock, and its lines' answer names none.
    state === 'cancelled'
      ? undefined
      : getLineAvailability({ entityId: order.entityId, kind: 'order', id: order.orderId }),
    holds ? listReservations(order) : undefined,
    holds && reach.canAdjust ? listHubs({}) : undefined,
  ]);
  return (
    <>
      {draw(answered<Availability>(availability))}
      {reservations?.ok === true ? (
        <ReservationsPanel
          entityId={order.entityId}
          orderId={order.orderId}
          initial={reservations.data}
          hubs={hubs?.ok === true ? hubs.data.hubs : []}
          today={istDate(new Date())}
          extendAuthority={reach.extendAuthority}
          canAdjust={reach.canAdjust}
        />
      ) : null}
    </>
  );
}

/** The items with their prices and what they add up to. */
async function Lines({
  order,
  availability,
}: {
  order: SalesOrderDto;
  availability: Availability | undefined;
}) {
  const t = await getTranslations('orders.page');
  return (
    <LinesWithTotals
      lines={order.lines}
      totals={order.totals}
      supplyKind={order.supplyKind}
      caption={t('items')}
      availability={availability}
    />
  );
}

/** What stops the next dispatch, the dispatches made, and the returns and leftovers. */
async function DispatchView({
  order,
  state,
  lines,
  reach,
}: {
  order: OrderRef;
  state: SalesOrderDto['state'];
  lines: readonly Pick<OrderLineWithoutPricesDto, 'itemId' | 'description'>[];
  reach: Reach;
}) {
  const { entityId, orderId } = order;
  const items = lines.flatMap((l): [string, string][] =>
    l.itemId === null ? [] : [[l.itemId, l.description]],
  );
  const [dispatches, gates, leftovers] = await Promise.all([
    listOrderDispatches({ entityId, salesOrderId: orderId }),
    // S4: what the next dispatch waits for, for whoever sends the goods and reads the order.
    reach.sendsGoods && stillSending(state) ? readOrderDispatchGates(order) : undefined,
    // R2: the leftover stock of the order's items, for a reader of stock.
    reach.readsStock && state !== 'cancelled' && items.length > 0
      ? listSurplusSuggestions({ entityId, itemIds: [...new Set(items.map(([id]) => id))] })
      : undefined,
  ]);
  if (!dispatches.ok) return <ViewFailed result={dispatches} />;
  const data: OrderDispatchesDto = dispatches.data;
  return (
    <>
      {gates?.ok === true ? (
        <OrderDispatchChecks payment={gates.data.payment} loan={gates.data.loan} />
      ) : null}
      <OrderDispatches
        entityId={entityId}
        salesOrderId={orderId}
        data={data}
        canDispatch={reach.sendsGoods}
      />
      <OrderReturns
        entityId={entityId}
        dispatches={data.dispatches}
        canReturn={reach.canAdjust}
        suggestions={leftovers?.ok === true ? leftovers.data : undefined}
        itemNames={Object.fromEntries(items)}
      />
    </>
  );
}

/** The payments, proformas and reminders, for a reader of payments, and the customer's loan. */
async function PaymentsView({ order, reach }: { order: OrderRef; reach: Reach }) {
  const [payments, reminders, loans] = await Promise.all([
    reach.readsPayments ? getOrderPayments(order) : undefined,
    // FN3: the payment reminders sent on WhatsApp.
    reach.readsPayments ? getOrderReminders(order) : undefined,
    getOrderLoans(order),
  ]);
  const refused = (result: ActionResult<unknown> | undefined) =>
    result === undefined || (!result.ok && result.error === 'forbidden');
  return (
    <>
      {payments?.ok === true ? (
        <OrderPaymentsPanel initial={payments.data} />
      ) : refused(payments) ? null : (
        <ViewFailed result={payments} />
      )}
      {payments?.ok !== true ? null : reminders?.ok === true ? (
        <OrderRemindersPanel reminders={reminders.data} />
      ) : (
        <ViewFailed result={reminders} />
      )}
      {loans.ok ? (
        <OrderLoanPanel initial={loans.data} />
      ) : refused(loans) ? null : (
        <ViewFailed result={loans} />
      )}
    </>
  );
}

async function PapersView({ order }: { order: OrderRef }) {
  const papers = await orderPapers(order);
  return papers.ok ? <OrderPapers papers={papers.data.papers} /> : <ViewFailed result={papers} />;
}

async function HistoryView({ read }: { read: ReturnType<typeof orderHistory> }) {
  const history = await read;
  return history.ok ? <OrderHistory history={history.data} /> : <ViewFailed result={history} />;
}

/** A view that could not be read says so, and the page around it stays. */
async function ViewFailed({ result }: { result: ActionResult<unknown> | undefined }) {
  const t = await getTranslations('orders.page');
  return (
    <ListFailed
      title={t('viewFailedTitle')}
      detail={t('failedDetail')}
      failure={result === undefined ? undefined : firstFailure(result)}
    />
  );
}
