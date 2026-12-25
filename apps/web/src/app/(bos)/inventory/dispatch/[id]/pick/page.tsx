import { hasGrant } from '@shakti/contracts';
import { UPLOAD_LIMITS } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { listSurplusSuggestions } from '../../../../../../actions/returns';
import { readPickBins } from '../../../../../../actions/stock-work';
import { factsOf } from '../../../../../../components/dispatch/dispatch-words';
import { DispatchTasks } from '../../../../../../components/dispatch/dispatch-tasks';
import { PickingScreen } from '../../../../../../components/dispatch/picking-screen';
import { LeftoverStock } from '../../../../../../components/returns/leftover-stock';
import { ReadFailed } from '../../../../../../components/screens/read-failed';
import { DrawnFor } from '../../../../../../components/shell/drawn-for';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { dispatchHref } from '../../../../../../screens/dispatch';
import { firstFailure } from '../../../../../../screens/result';
import { grantsIn, readDispatchOf } from '../../read';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('picking.title'),
  );
}

/**
 * Picking a dispatch by scan (docs/03-roadmap-appendix/phase3.md §8.1): only a draft dispatch, for a
 * holder of `inventory.dispatch.write` in its company; any other goes back to its page.
 */
export default async function PickPage({ params }: { params: Promise<{ id: string }> }) {
  const { principal, access } = await screenAccess(navRequires('inventory-dispatch'));
  const { id } = await params;
  const result = await readDispatchOf(principal, access, id);
  if (result === undefined) notFound();
  const [t, shelf] = await Promise.all([
    getTranslations('dispatch'),
    getTranslations('inventory.shelf'),
  ]);
  if (!result.ok) {
    return (
      <Page
        width="form"
        title={t('picking.title')}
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
  const { entityId } = dispatch;
  if (
    dispatch.state !== 'draft' ||
    !hasGrant(grantsIn(principal, access, entityId), 'inventory.dispatch.write', 'entity')
  ) {
    redirect(dispatchHref(dispatch.id));
  }
  const [bins, suggestions] = await Promise.all([
    readPickBins({ entityId, dispatchId: dispatch.id }),
    // R2: leftover stock of the lines' items, which a line may take in place of picked stock.
    dispatch.kind !== 'transfer' && dispatch.lines.length > 0
      ? listSurplusSuggestions({
          entityId,
          itemIds: [...new Set(dispatch.lines.map((line) => line.itemId))],
          dispatchId: dispatch.id,
        })
      : undefined,
  ]);
  const binsOf = new Map(
    (bins.ok ? bins.data.lines : []).map((line) => [
      line.lineId,
      // A bin a live count hides is said to be hidden, not that there is none.
      line.bins.length === 0 && line.counted ? [shelf('counted')] : line.bins.map((b) => b.code),
    ]),
  );
  const lines = dispatch.lines
    .map((line) => ({
      id: line.id,
      itemName: line.itemName,
      sku: line.sku,
      unit: line.unit,
      tracked: line.tracked,
      qty: line.qty,
      qtyPicked: line.qtyPicked,
      bins: binsOf.get(line.id) ?? [],
    }))
    // In the order of the bins, so the store walks its shelves once; a line with no bin comes last.
    .toSorted((a, b) =>
      (a.bins[0] ?? '\uffff').localeCompare(b.bins[0] ?? '\uffff', 'en', { numeric: true }),
    );
  const photo = UPLOAD_LIMITS.arrival_photo;
  return (
    <DispatchTasks
      dispatch={factsOf(dispatch)}
      packageIds={[]}
      photoLimit={{ contentTypes: photo?.contentTypes ?? [], maxBytes: photo?.maxBytes ?? 0 }}
      start={undefined}
    >
      <DrawnFor>
        <PickingScreen
          entityId={entityId}
          dispatchId={dispatch.id}
          customer={
            dispatch.kind === 'transfer'
              ? t('toHub', { hub: dispatch.toHubName ?? '' })
              : (dispatch.customerName ?? dispatch.soNo ?? t('orderHidden'))
          }
          about={t('picking.about', {
            number: String(dispatch.dispatchNo),
            hub: dispatch.fromHubName,
          })}
          lines={lines}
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
              canUse
            />
          ) : null}
        </PickingScreen>
      </DrawnFor>
    </DispatchTasks>
  );
}
