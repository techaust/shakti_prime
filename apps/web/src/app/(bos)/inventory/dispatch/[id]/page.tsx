import { hasGrant, type DispatchSheetDto } from '@shakti/contracts';
import { UPLOAD_LIMITS, WORKSHOP_DEFAULTS } from '@shakti/domain';
import { Button, StatusBadge, type StatusTone } from '@shakti/ui';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readDispatchHolds } from '../../../../../actions/dispatch-gates';
import { getArrivalRecord } from '../../../../../actions/field-jobs';
import { listSurplusSuggestions } from '../../../../../actions/returns';
import { readPickBins } from '../../../../../actions/stock-work';
import { DispatchBand } from '../../../../../components/dispatch/dispatch-band';
import { DispatchSheet, DispatchSteps } from '../../../../../components/dispatch/dispatch-sheet';
import {
  DispatchMore,
  DispatchPlace,
  DispatchTasks,
  OpenFileButton,
  type DispatchMoreItem,
} from '../../../../../components/dispatch/dispatch-tasks';
import { EWAY_HOLDS } from '../../../../../components/dispatch/dispatch-words';
import { LeftoverStock } from '../../../../../components/returns/leftover-stock';
import { ReadFailed } from '../../../../../components/screens/read-failed';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../../screens/access';
import {
  DISPATCH_ACTS,
  dispatchActions,
  type DispatchAct,
  type DispatchActions,
} from '../../../../../screens/dispatch';
import { withQuery } from '../../../../../screens/grown-list';
import { orderHref } from '../../../../../screens/orders';
import { firstFailure } from '../../../../../screens/result';
import { customerReturnHref, logLeftoversHref } from '../../../../../screens/returns';
import { oneOf } from '../../../../../screens/words';
import { grantsIn, readDispatchOf } from '../read';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('sheet.title'),
  );
}

const BADGE = {
  draft: 'info',
  ready: 'success',
  in_transit: 'info',
  delivered: 'success',
  cancelled: 'neutral',
} as const satisfies Record<DispatchSheetDto['state'], StatusTone>;

/** The form the address asks for, when the person may still use it. */
function actAsked(
  value: string | string[] | undefined,
  allowed: DispatchActions,
): DispatchAct | undefined {
  return typeof value === 'string' && oneOf(DISPATCH_ACTS, value) && allowed[value]
    ? value
    : undefined;
}

/**
 * A dispatch (docs/03-roadmap-appendix/phase3.md §8.1): whom it goes to, the one thing it waits for
 * with its button, its steps, what it carries, what is checked before it leaves and the trip. The
 * address names no company; one the person may not read shows the not-found screen. `?act=` opens
 * the form a button of the list asked for.
 */
export default async function DispatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access } = await screenAccess(navRequires('inventory-dispatch'));
  const { id } = await params;
  const result = await readDispatchOf(principal, access, id);
  if (result === undefined) notFound();
  const t = await getTranslations('dispatch');
  if (!result.ok) {
    return (
      <Page
        title={t('sheet.title')}
        back={{ href: '/inventory/dispatch', label: t('title') }}
      >
        <ReadFailed
          title={t('sheet.failed')}
          failure={firstFailure(result) ?? { error: 'internal', attempt: 0 }}
        />
      </Page>
    );
  }
  const dispatch = result.data;
  const { entityId, state } = dispatch;
  const grants = grantsIn(principal, access, entityId);
  const can = (key: Parameters<typeof hasGrant>[1], scope: 'entity' | 'own' = 'entity') =>
    hasGrant(grants, key, scope);
  const picked = dispatch.lines.some((line) => Number(line.qtyPicked) > 0);
  const forOrder = dispatch.kind !== 'transfer';
  const own = { entityId, dispatchId: dispatch.id };
  const [waits, bins, arrival, suggestions, returns, labels] = await Promise.all([
    // When what holds it cannot be read, Send off stays: its command checks the gate.
    state === 'ready' ? readDispatchHolds(own) : undefined,
    state === 'draft' ? readPickBins(own) : undefined,
    // F3: who recorded the arrival in the field app.
    dispatch.arrivalPhotoFileId === null ? undefined : getArrivalRecord(own),
    // R2: leftover stock of the lines' items.
    forOrder && state === 'draft' && dispatch.lines.length > 0
      ? listSurplusSuggestions({
          ...own,
          itemIds: [...new Set(dispatch.lines.map((line) => line.itemId))],
        })
      : undefined,
    getTranslations('returns'),
    getTranslations('inventory.labels'),
  ]);
  const holds = waits?.ok === true ? waits.data.holds : [];
  const allowed = dispatchActions(
    state,
    {
      dispatch: can('inventory.dispatch.write'),
      eway: can('inventory.eway.write'),
      // Whoever prints the serial and bin labels prints a dispatch's (INV-07).
      labels: can('inventory.stock.move'),
    },
    { picked, held: holds.length > 0 },
  );
  const now = new Date();
  const bill = dispatch.ewayBills[0];
  const billEnds =
    state === 'in_transit' &&
    bill !== undefined &&
    Date.parse(bill.validUntil) <=
      now.getTime() + WORKSHOP_DEFAULTS.dispatch.ewayWarningHours * 3_600_000;
  const takesBack = forOrder && state === 'delivered' && can('inventory.stock.adjust');
  // Whoever sends goods opens every order of the company, in full or without its prices.
  const opensOrder = can('inventory.dispatch.write') && can('crm.account.read', 'own');
  const order =
    opensOrder && dispatch.salesOrderId !== null
      ? orderHref(entityId, dispatch.salesOrderId)
      : undefined;
  const challan = dispatch.challan?.pdfFileId ?? null;
  const left = dispatch.lines.some((line) => Number(line.qtyPicked) < Number(line.qty));
  const firstHold = holds[0];
  const bandBills = (firstHold !== undefined && EWAY_HOLDS.has(firstHold)) || billEnds;

  const more: DispatchMoreItem[] = [
    ...(order !== undefined && challan !== null
      ? [{ id: 'order', label: t('more.order'), href: order }]
      : []),
    ...(allowed.ready && left
      ? [{ id: 'ready', label: t('more.readyPart'), task: 'ready' as const }]
      : []),
    ...(allowed.eway && !bandBills
      ? [{ id: 'eway', label: bill === undefined ? t('more.eway') : t('more.ewayNew'), task: 'eway' as const }]
      : []),
    ...(allowed.deliver && billEnds && allowed.eway
      ? [{ id: 'deliver', label: t('band.recordArrival'), task: 'deliver' as const }]
      : []),
    ...(allowed.labels && dispatch.packages.length > 0
      ? [
          {
            id: 'labels',
            label: labels('packages', { count: dispatch.packages.length }),
            task: 'labels' as const,
          },
        ]
      : []),
    ...(dispatch.arrivalPhotoFileId === null
      ? []
      : [{ id: 'photo', label: t('more.photo'), fileId: dispatch.arrivalPhotoFileId }]),
    ...(takesBack
      ? [
          {
            id: 'return',
            label: returns('recordReturn'),
            href: customerReturnHref(entityId, dispatch.id),
          },
          {
            id: 'leftovers',
            label: returns('surplus.logLeftovers'),
            href: logLeftoversHref(entityId, dispatch.id),
          },
        ]
      : []),
    ...(allowed.cancel
      ? [{ id: 'cancel', label: t('more.cancel'), serious: true, task: 'cancel' as const }]
      : []),
  ];
  const photo = UPLOAD_LIMITS.arrival_photo;
  const company = companyNames(access)[entityId] ?? '';
  const badge = holds.length > 0 ? t('sheet.cannotLeave') : t(`states.${state}`);

  return (
    <DispatchTasks
      dispatch={{
        id: dispatch.id,
        entityId,
        dispatchNo: dispatch.dispatchNo,
        kind: dispatch.kind,
        vehicleNo: dispatch.vehicleNo,
        driverName: dispatch.driverName,
        driverPhone: dispatch.driverPhone,
        challanNo: dispatch.challan?.challanNo ?? null,
        picked: dispatch.lines
          .filter((line) => Number(line.qtyPicked) > 0)
          .map((line) => ({ lineId: line.id, qty: line.qtyPicked })),
      }}
      packageIds={dispatch.packages.map((p) => p.id)}
      photoLimit={{ contentTypes: photo?.contentTypes ?? [], maxBytes: photo?.maxBytes ?? 0 }}
      start={actAsked((await searchParams).act, allowed)}
    >
      <Page
        title={
          forOrder
            ? (dispatch.customerName ?? dispatch.soNo ?? t('orderHidden'))
            : t('toHub', { hub: dispatch.toHubName ?? '' })
        }
        badge={
          <StatusBadge tone={holds.length > 0 ? 'warning' : BADGE[state]}>{badge}</StatusBadge>
        }
        description={
          dispatch.soNo === null
            ? t('sheet.about', {
                number: String(dispatch.dispatchNo),
                kind: t(`kinds.${dispatch.kind}`),
                company,
              })
            : t('sheet.aboutOrder', {
                number: String(dispatch.dispatchNo),
                order: dispatch.soNo,
                company,
              })
        }
        back={{
          href: withQuery('/inventory/dispatch', {
            view: state === 'in_transit' ? 'on_the_road' : state === 'delivered' ? state : undefined,
          }),
          label: t('title'),
        }}
        {...(challan !== null
          ? {
              secondary: <OpenFileButton fileId={challan}>{t('more.challan')}</OpenFileButton>,
            }
          : order !== undefined
            ? {
                secondary: (
                  <Button asChild variant="secondary">
                    <Link href={order}>{t('more.order')}</Link>
                  </Button>
                ),
              }
            : {})}
        {...(more.length === 0
          ? {}
          : {
              more: (
                <DispatchMore
                  label={t('more.label', { number: String(dispatch.dispatchNo) })}
                  items={more}
                />
              ),
            })}
      >
        <DispatchPlace label={t('sheet.waits')}>
          <DispatchBand
            dispatch={dispatch}
            holds={holds}
            allowed={allowed}
            billEnds={billEnds}
            now={now}
          />
        </DispatchPlace>
        <DispatchSteps dispatch={dispatch} held={holds.length > 0} now={now} />
        <DispatchSheet
          dispatch={dispatch}
          arrival={arrival?.ok === true ? arrival.data : null}
          bins={bins?.ok === true ? bins.data : undefined}
          opensOrder={opensOrder}
          now={now}
        >
          {suggestions?.ok === true ? (
            <LeftoverStock
              entityId={entityId}
              dispatchId={dispatch.id}
              lines={dispatch.lines.map((line) => ({
                id: line.id,
                itemId: line.itemId,
                itemName: line.itemName,
                open: Number(line.qty) - Number(line.qtyPicked),
              }))}
              suggestions={suggestions.data}
              canUse={allowed.pick}
            />
          ) : null}
        </DispatchSheet>
      </Page>
    </DispatchTasks>
  );
}
