import type { DispatchSheetDto } from '@shakti/contracts';
import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { readDispatchSheet } from '../../../../../../actions/dispatch';
import { listSurplusSuggestions } from '../../../../../../actions/returns';
import type { ActionResult } from '../../../../../../actions/result';
import { PickingScreen } from '../../../../../../components/dispatch/picking-screen';
import { LeftoverStock } from '../../../../../../components/returns/leftover-stock';
import { FailureMessage } from '../../../../../../components/screens/failure';
import { Page } from '../../../../../../components/shell/page';
import { navRequires } from '../../../../../../nav';
import { screenAccess, screenTitle } from '../../../../../../screens/access';
import { dispatchHref } from '../../../../../../screens/dispatch';
import { dispatchCompanies } from '../../companies';
import { firstFailure } from '../../../../../../screens/result';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('inventory-dispatch'),
    (await getTranslations('dispatch'))('picking.title'),
  );
}

/**
 * Picking a dispatch by scan (docs/03-roadmap-appendix/phase3.md §8.1): only a draft dispatch, for a
 * holder of `inventory.dispatch.write` in its company; any other goes back to its sheet.
 */
export default async function PickPage({ params }: { params: Promise<{ id: string }> }) {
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
      <Page title={t('picking.title')}>
        <FailureMessage failure={firstFailure(result)} />
      </Page>
    );
  }
  const dispatch = result.data;
  const grants =
    access.entities.find((e) => e.entityId === dispatch.entityId)?.grants ?? principal.permissions;
  if (dispatch.state !== 'draft' || !hasGrant(grants, 'inventory.dispatch.write', 'entity')) {
    redirect(dispatchHref(dispatch.id));
  }
  // R2: leftover stock of the lines' items, which a line may take in place of picked stock.
  const suggestions =
    dispatch.kind !== 'transfer' && dispatch.lines.length > 0
      ? await listSurplusSuggestions({
          entityId: dispatch.entityId,
          itemIds: [...new Set(dispatch.lines.map((l) => l.itemId))],
          dispatchId: dispatch.id,
        })
      : undefined;
  return (
    <Page
      title={t('picking.heading', { number: dispatch.dispatchNo })}
      description={t('picking.intro')}
    >
      {suggestions?.ok === true ? (
        <div className="mx-auto w-full max-w-md">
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
            canUse
          />
        </div>
      ) : null}
      <PickingScreen
        // R2: a fresh screen when leftover stock changes a line, so its quantity starts from what is left.
        key={dispatch.lines.map((l) => l.qtyPicked).join(',')}
        entityId={dispatch.entityId}
        dispatchId={dispatch.id}
        lines={dispatch.lines}
      />
    </Page>
  );
}
