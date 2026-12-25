import { hasGrant, type ExtendAuthority, type Principal } from '@shakti/contracts';
import { seesOrdersWithoutPrices } from '@shakti/domain';
import { Button } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getOrderReminders } from '../../../../../actions/collections';
import { getOrderPayments } from '../../../../../actions/finance';
import type { ReactNode } from 'react';
import { listOrderDispatches } from '../../../../../actions/dispatch';
import { readOrderDispatchGates } from '../../../../../actions/dispatch-gates';
import { listHubs } from '../../../../../actions/inventory';
import { getOrderLoans } from '../../../../../actions/loans';
import { getOrder, getOrderWithoutPrices } from '../../../../../actions/orders';
import { getLineAvailability, listReservations } from '../../../../../actions/reservations';
import { OrderDispatchChecks } from '../../../../../components/dispatch/dispatch-gates';
import { OrderDispatches } from '../../../../../components/dispatch/order-dispatches';
import { listSurplusSuggestions } from '../../../../../actions/returns';
import { OrderReturns } from '../../../../../components/returns/order-returns';
import { OrderPaymentsPanel } from '../../../../../components/finance/order-payments-panel';
import { OrderRemindersPanel } from '../../../../../components/finance/order-reminders-panel';
import { OrderLoanPanel } from '../../../../../components/loans/order-loan-panel';
import { OrderScreen } from '../../../../../components/orders/order-screen';
import { OrderWithoutPricesScreen } from '../../../../../components/orders/order-without-prices-screen';
import { StartProject } from '../../../../../components/projects/start-project';
import { SoldProjects } from '../../../../../components/sold/sold-projects';
import { SoldWarranty } from '../../../../../components/sold/sold-warranty';
import { readSoldProjects, readSoldWarranty } from '../../../../../actions/sold';
import { orderProject } from '../../../../../actions/projects';
import { projectHref } from '../../../../../screens/projects';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import { firstFailure } from '../../../../../screens/result';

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

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(navRequires('orders'), (await getTranslations('orders'))('title'));
}

/**
 * One order (docs/03-roadmap-appendix/phase1.md §8.3): its lines and totals, and confirming, releasing or
 * cancelling it; below them its Loan tab (docs/03-roadmap-appendix/phase4.md §6.2) and its Payments
 * tab (docs/03-roadmap-appendix/phase5.md §6.1). Whoever sends the goods and may not read the order
 * in full gets it without its prices: its items, what it waits for, its holds, dispatches and
 * returns. An order the caller may not read, or an address
 * that names none, shows the not-found screen.
 */
export default async function OrderPage({ params }: { params: Promise<Params> }) {
  const { access, principal } = await screenAccess(navRequires('orders'));
  const { entityId: rawEntityId, orderId } = await params;
  const entityId = Number(rawEntityId);
  if (!Number.isInteger(entityId) || entityId < 1 || entityId > 32_767 || !UUID.test(orderId)) {
    notFound();
  }
  const readsStock = hasGrant(principal.permissions, 'inventory.stock.read', 'entity');
  const canAdjust = hasGrant(principal.permissions, 'inventory.stock.adjust', 'entity');
  // The order, its Loan tab (J2), its stock (H2) and its Payments tab (FN1) are read at once. A
  // caller who may not read the customer's loans sees the order without the Loan tab; a caller
  // without finance.read sees it without the Payments tab, and the Payments tab's own failure is
  // shown in its place.
  // D2: the order's Dispatch tab, for whoever reads its stock or dispatches it.
  const canDispatch = hasGrant(principal.permissions, 'inventory.dispatch.write', 'entity');
  const [
    order,
    withoutPrices,
    loans,
    availability,
    reservations,
    hubs,
    payments,
    reminders,
    dispatches,
    gates,
  ] = await Promise.all([
    getOrder({ entityId, orderId }),
    seesOrdersWithoutPrices(principal) ? getOrderWithoutPrices({ entityId, orderId }) : undefined,
    getOrderLoans({ entityId, orderId }),
    // H2: each line's availability, and the holds for a reader of stock.
    getLineAvailability({ entityId, kind: 'order', id: orderId }),
    readsStock ? listReservations({ entityId, orderId }) : undefined,
    canAdjust ? listHubs({}) : undefined,
    getOrderPayments({ entityId, orderId }),
    // FN3: the payment reminders sent on WhatsApp, for whoever reads the order's payments.
    getOrderReminders({ entityId, orderId }),
    readsStock || canDispatch
      ? listOrderDispatches({ entityId, salesOrderId: orderId })
      : undefined,
    // S4: what the next dispatch waits for, for whoever sends the goods.
    canDispatch ? readOrderDispatchGates({ entityId, orderId }) : undefined,
  ]);
  const hidden = !order.ok && ['order_missing', 'forbidden'].includes(order.error);
  // The order as the caller may read it: in full, else without its prices.
  const shown = hidden && withoutPrices !== undefined ? withoutPrices : order;
  if (!shown.ok && ['order_missing', 'forbidden'].includes(shown.error)) notFound();
  // R2: the leftover stock of the order's items, for a reader of stock on an order past its draft.
  const orderItems: [string, string][] = shown.ok
    ? shown.data.lines
        .filter((l) => l.itemId !== null)
        .map((l): [string, string] => [l.itemId ?? '', l.description])
    : [];
  const leftovers =
    readsStock &&
    shown.ok &&
    !['draft', 'cancelled'].includes(shown.data.state) &&
    orderItems.length > 0
      ? await listSurplusSuggestions({
          entityId,
          itemIds: [...new Set(orderItems.map(([itemId]) => itemId))],
        })
      : undefined;
  const t = await getTranslations('orders');
  // J1: the order's project, or Start project for a manager when a confirmed order has none.
  let projectPart: ReactNode;
  if (order.ok && hasGrant(principal.permissions, 'projects.read', 'own')) {
    const project = await orderProject({ entityId, orderId });
    const words = await getTranslations('projects.order');
    if (project.ok && project.data !== null) {
      projectPart = (
        <Link
          href={projectHref(entityId, project.data.id)}
          className="text-accent-text hover:underline"
        >
          {words('link', { projectNo: project.data.projectNo })}
        </Link>
      );
    } else if (
      project.ok &&
      !['draft', 'cancelled'].includes(order.data.state) &&
      hasGrant(principal.permissions, 'projects.write', 'entity')
    ) {
      projectPart = <StartProject entityId={entityId} orderId={orderId} soNo={order.data.soNo} />;
    }
  }
  // Whoever sold the order answers its customer: how its project stands, for a reader of their own
  // projects at most (the others have the project's link), and the warranty of its goods.
  const [soldProjects, soldWarranty] =
    order.ok && order.data.state !== 'draft'
      ? await Promise.all([
          hasGrant(principal.permissions, 'projects.sold.read', 'own') &&
          !hasGrant(principal.permissions, 'projects.read', 'entity')
            ? readSoldProjects({ entityId, orderId })
            : undefined,
          hasGrant(principal.permissions, 'inventory.warranty.raise', 'own')
            ? readSoldWarranty({ entityId, orderId })
            : undefined,
        ])
      : [];
  const company = companyNames(access)[entityId] ?? '';
  // A cancelled order asks for no stock, and its lines' answer names none: the column goes.
  const lineStock =
    availability.ok && shown.ok && shown.data.state !== 'cancelled' ? availability.data : undefined;
  const stock =
    reservations?.ok === true
      ? {
          reservations: reservations.data,
          hubs: hubs?.ok === true ? hubs.data.hubs : [],
          extendAuthority: extendAuthorityOf(principal),
          canAdjust,
        }
      : undefined;
  const movement =
    dispatches?.ok === true && shown.ok && shown.data.state !== 'draft' ? (
      <>
        <OrderDispatches
          entityId={entityId}
          salesOrderId={orderId}
          data={dispatches.data}
          canDispatch={canDispatch}
        />
        <OrderReturns
          entityId={entityId}
          dispatches={dispatches.data.dispatches}
          canReturn={canAdjust}
          suggestions={leftovers?.ok === true ? leftovers.data : undefined}
          itemNames={Object.fromEntries(orderItems)}
        />
      </>
    ) : null;
  if (hidden && withoutPrices?.ok === true) {
    return (
      <OrderWithoutPricesScreen
        key={`${orderId}:${withoutPrices.data.state}`}
        order={withoutPrices.data}
        company={company}
        availability={lineStock}
        stock={stock}
      >
        {movement}
      </OrderWithoutPricesScreen>
    );
  }
  return order.ok ? (
    <OrderScreen
      // A fresh screen when the order moves on, so its stock reads again with it.
      key={`${order.data.id}:${order.data.state}`}
      initial={order.data}
      company={company}
      availability={lineStock}
      stock={stock}
      project={projectPart}
    >
      {gates === undefined ? null : gates.ok ? (
        // The Payments and Loan parts below say the same to a person who reads them.
        <OrderDispatchChecks
          payment={payments.ok ? null : gates.data.payment}
          loan={loans.ok ? null : gates.data.loan}
        />
      ) : (
        <FailureMessage failure={firstFailure(gates)} />
      )}
      {soldProjects === undefined ? null : (
        <SoldProjects entityId={entityId} answer={soldProjects} showOrder={false} />
      )}
      {soldWarranty === undefined ? null : (
        <SoldWarranty entityId={entityId} answer={soldWarranty} showOrder={false} />
      )}
      {movement}
      {loans.ok ? <OrderLoanPanel initial={loans.data} /> : null}
      {payments.ok ? (
        <OrderPaymentsPanel initial={payments.data} />
      ) : payments.error === 'forbidden' ? null : (
        // A reader without finance.read sees no tab; any other failure says so (review finding 11).
        <FailureMessage failure={firstFailure(payments)} />
      )}
      {!payments.ok ? null : reminders.ok ? (
        <OrderRemindersPanel reminders={reminders.data} />
      ) : (
        <FailureMessage failure={firstFailure(reminders)} />
      )}
    </OrderScreen>
  ) : (
    <Page
      title={t('title')}
      width="detail"
      actions={
        <Button asChild variant="secondary">
          <Link href="/orders">{t('page.back')}</Link>
        </Button>
      }
    >
      <FailureMessage failure={firstFailure(shown)} />
    </Page>
  );
}
