import { hasGrant, type DispatchSheetDto } from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import { Button } from '@shakti/ui';
import type { Metadata, Route } from 'next';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { readDispatchSheet } from '../../../../../actions/dispatch';
import { readDispatchHolds } from '../../../../../actions/dispatch-gates';
import { getArrivalRecord } from '../../../../../actions/field-jobs';
import { listSurplusSuggestions } from '../../../../../actions/returns';
import type { ActionResult } from '../../../../../actions/result';
import { DispatchActionsBar } from '../../../../../components/dispatch/dispatch-actions';
import { DispatchSheet } from '../../../../../components/dispatch/dispatch-sheet';
import { DispatchWaits } from '../../../../../components/dispatch/dispatch-waits';
import { LeftoverStock } from '../../../../../components/returns/leftover-stock';
import { FailureMessage } from '../../../../../components/screens/failure';
import { Page } from '../../../../../components/shell/page';
import { navRequires } from '../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../screens/access';
import { dispatchActions } from '../../../../../screens/dispatch';
import { customerReturnHref, logLeftoversHref } from '../../../../../screens/returns';
import { dispatchCompanies } from '../companies';
import { firstFailure } from '../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('sheet.title'),
  );
}

/**
 * The dispatch sheet (docs/03-roadmap-appendix/phase3.md §8.1): the dispatch, its lines and what
 * was picked, its packages, challan and e-way bills, the vehicle and the arrival; the moves its
 * state allows the person. The dispatch is read in the companies the person reads dispatches in,
 * so the address names no company; one the person may not read shows the not-found screen.
 */
export default async function DispatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access } = await screenAccess(navRequires('inventory-dispatch'));
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await getTranslations('dispatch');
  let result: ActionResult<DispatchSheetDto> | undefined;
  for (const entityId of Object.keys(dispatchCompanies(principal, access.entities)).map(Number)) {
    result = await readDispatchSheet({ entityId, dispatchId: id });
    if (result.ok || result.error !== 'dispatch_missing') break;
  }
  if (result === undefined || (!result.ok && result.error === 'dispatch_missing')) notFound();
  if (!result.ok) {
    return (
      <Page title={t('sheet.title')}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const dispatch = result.data;
  // The company's own grants decide what the sheet offers in it.
  const grants =
    access.entities.find((e) => e.entityId === dispatch.entityId)?.grants ?? principal.permissions;
  const canDispatch = hasGrant(grants, 'inventory.dispatch.write', 'entity');
  const picked = dispatch.lines.some((l) => Number(l.qtyPicked) > 0);
  // When what holds the dispatch cannot be read, Send off stays: its command checks the gate.
  const waits =
    dispatch.state === 'ready'
      ? await readDispatchHolds({ entityId: dispatch.entityId, dispatchId: dispatch.id })
      : undefined;
  const holds = waits?.ok === true ? waits.data.holds : [];
  const allowed = dispatchActions(
    dispatch.state,
    {
      dispatch: canDispatch,
      eway: hasGrant(grants, 'inventory.eway.write', 'entity'),
      // Whoever prints the serial and bin labels prints a dispatch's (INV-07).
      labels: hasGrant(grants, 'inventory.stock.move', 'entity'),
    },
    { picked, held: holds.length > 0 },
  );
  // F3: who recorded the arrival in the field app.
  const arrival =
    dispatch.arrivalPhotoFileId === null
      ? undefined
      : await getArrivalRecord({ entityId: dispatch.entityId, dispatchId: dispatch.id });
  const photo = UPLOAD_LIMITS.arrival_photo;
  const cancelled = dispatch.state === 'cancelled';
  // R2: leftover stock of the lines' items, and a delivered dispatch's return and leftovers.
  const returns = await getTranslations('returns');
  const suggestions =
    dispatch.kind !== 'transfer' && dispatch.state === 'draft' && dispatch.lines.length > 0
      ? await listSurplusSuggestions({
          entityId: dispatch.entityId,
          itemIds: [...new Set(dispatch.lines.map((l) => l.itemId))],
          dispatchId: dispatch.id,
        })
      : undefined;
  const takesBack =
    dispatch.kind !== 'transfer' &&
    dispatch.state === 'delivered' &&
    hasGrant(grants, 'inventory.stock.adjust', 'entity');
  return (
    <Page
      title={t('sheet.heading', { number: dispatch.dispatchNo })}
      description={t('sheet.intro')}
      actions={
        <Button asChild variant="secondary">
          <Link href={`/inventory/dispatch?company=${String(dispatch.entityId)}` as Route}>
            {t('sheet.back')}
          </Link>
        </Button>
      }
    >
      <DispatchActionsBar
        dispatch={{
          id: dispatch.id,
          entityId: dispatch.entityId,
          dispatchNo: dispatch.dispatchNo,
          vehicleNo: dispatch.vehicleNo,
          challanNo: dispatch.challan?.challanNo ?? null,
          challanFileId:
            (cancelled ? dispatch.challan?.cancelledPdfFileId : dispatch.challan?.pdfFileId) ??
            null,
          cancelled,
          printedBefore: cancelled && (dispatch.challan?.pdfFileId ?? null) !== null,
          arrivalFileId: dispatch.arrivalPhotoFileId,
          picked: dispatch.lines
            .filter((l) => Number(l.qtyPicked) > 0)
            .map((l) => ({ lineId: l.id, qty: l.qtyPicked })),
          packageIds: dispatch.packages.map((p) => p.id),
        }}
        allowed={allowed}
        photoLimit={{
          contentTypes: photo?.contentTypes ?? [],
          maxBytes: photo?.maxBytes ?? 0,
        }}
      />
      <DispatchWaits
        holds={holds}
        nothingPicked={canDispatch && dispatch.state === 'draft' && !picked}
      />
      {takesBack ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary">
            <Link href={customerReturnHref(dispatch.entityId, dispatch.id)}>
              {returns('recordReturn')}
            </Link>
          </Button>
          <Button asChild variant="secondary">
            <Link href={logLeftoversHref(dispatch.entityId, dispatch.id)}>
              {returns('surplus.logLeftovers')}
            </Link>
          </Button>
        </div>
      ) : null}
      {suggestions?.ok === true ? (
        <LeftoverStock
          entityId={dispatch.entityId}
          dispatchId={dispatch.id}
          lines={dispatch.lines.map((l) => ({
            id: l.id,
            itemId: l.itemId,
            itemName: l.itemName,
            open: Number(l.qty) - Number(l.qtyPicked),
          }))}
          suggestions={suggestions.data}
          canUse={allowed.pick}
        />
      ) : null}
      <DispatchSheet dispatch={dispatch} arrival={arrival?.ok === true ? arrival.data : null} />
    </Page>
  );
}
