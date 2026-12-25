import type {
  ItemDetailDto,
  KitDetailDto,
  PricesOnListsDto,
  StockBalancePageDto,
} from '@shakti/contracts';
import { EmptyState } from '@shakti/ui';
import { NoticeBand } from '@shakti/ui/notice-band';
import { Section } from '@shakti/ui/section';
import type { Route } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { getItem, getKit } from '../../actions/catalogue';
import { listStockBalances } from '../../actions/inventory';
import { listPriceChanges, readPricesOnLists } from '../../actions/pricing';
import { canChooseAllCompanies } from '../../screens/access';
import { pricesAccess } from '../../screens/items-access';
import { isId, kindHref, mayChangeList, PRICES, type CatalogueKind } from '../../screens/prices';
import { firstFailure } from '../../screens/result';
import { ItemDetails } from '../catalogue/item-details';
import { KitHolds } from '../catalogue/kit-holds';
import { AddCurve } from '../catalogue/add-curve';
import { PumpCurve } from '../catalogue/pump-curve';
import { EditButton, RecordColumns, StoppedBadge, StoppedNote } from '../catalogue/record-parts';
import { ItemMore, KeepOut, KitMore } from '../catalogue/record-more';
import { ListFailed } from '../sales-lists/list-failed';
import { Page } from '../shell/page';
import { FreeToSell } from './free-to-sell';
import { OwnLists } from './own-lists';
import { PriceChanges } from './price-changes';
import { PriceOnLists } from './price-on-lists';
import { SetPriceButton } from './set-price';

type Found = { kind: 'items'; record: ItemDetailDto } | { kind: 'kits'; record: KitDetailDto };

/** The item or the kit; the not-found screen for an address that names none. */
async function read(kind: CatalogueKind, id: string) {
  const answer = kind === 'items' ? await getItem({ itemId: id }) : await getKit({ kitId: id });
  if (!answer.ok && /_missing$|^not_found$/.test(answer.error)) notFound();
  return answer;
}

/**
 * One item or one kit (docs/01-blueprint.md §8.3): what it costs on each price list today and what
 * waits, every change of its price, whether it is there to sell, and what it is. An Executive sets
 * a price here; whoever keeps the catalogue changes its details. Selling prices only.
 */
export async function PricedRecordPage({ kind, id }: { kind: CatalogueKind; id: string }) {
  if (!isId(id)) notFound();
  const screen = await pricesAccess(`/${kind}/${id}`);
  const { activeEntityId, can, companies, write } = screen;
  const target = kind === 'items' ? { itemId: id } : { kitId: id };
  const readsStock = can('inventory.stock.read', 'entity');
  const [answer, prices, changes, bins] = await Promise.all([
    read(kind, id),
    readPricesOnLists({
      ...target,
      ...(activeEntityId === undefined ? {} : { entityId: activeEntityId }),
    }),
    listPriceChanges(target),
    kind === 'items' && readsStock && activeEntityId !== undefined
      ? listStockBalances({ entityId: activeEntityId, itemId: id, limit: 100 })
      : undefined,
  ]);
  const t = await getTranslations('priceMaster');
  const words = await getTranslations('catalogue');
  const back = {
    href: kindHref(PRICES, kind),
    label: kind === 'items' ? t('title') : t('views.kits'),
  };
  if (!answer.ok) {
    return (
      <Page title={words(`views.${kind}`)} back={back}>
        <ListFailed
          title={words('failed.record')}
          detail={words('failed.detail')}
          failure={firstFailure(answer)}
        />
      </Page>
    );
  }
  const found = { kind, record: answer.data } as Found;
  const { record } = found;
  const changeable =
    prices.ok && record.isActive ? prices.data.lists.filter((l) => mayChangeList(l, screen)) : [];
  // Only a list for all companies is there to change, and one company is chosen.
  const chooseAll =
    screen.setsPrices &&
    record.isActive &&
    prices.ok &&
    changeable.length === 0 &&
    prices.data.lists.length > 0 &&
    canChooseAllCompanies(screen);
  const edits = write === 'now' && record.isActive;
  const unit = found.kind === 'items' ? found.record.unit : 'set';
  return (
    <Page
      title={record.name}
      description={
        found.kind === 'items'
          ? words('soldBy', { code: record.sku, unit: words(`each.${found.record.unit}`) })
          : words('soldAsSet', { code: record.sku })
      }
      back={back}
      badge={<StoppedBadge sold={record.isActive} />}
      width="detail"
      primary={
        changeable.length > 0 ? (
          <SetPriceButton
            target={{ key: target, name: record.name, unit: words(`each.${unit}`) }}
            lists={changeable}
            companies={companies}
          />
        ) : (
          edits && <EditButton base={PRICES} kind={kind} id={id} main />
        )
      }
      secondary={
        changeable.length > 0 &&
        edits && <EditButton base={PRICES} kind={kind} id={id} main={false} />
      }
      more={edits && <RecordMore found={found} />}
    >
      {write === 'now' && found.kind === 'items' && found.record.takenOutByUndo ? (
        <KeepOut item={found.record} />
      ) : (
        <StoppedNote kind={found.kind === 'items' ? 'item' : 'kit'} sold={record.isActive} />
      )}
      {chooseAll ? <NoticeBand tone="plain" title={t('groupListNote')} /> : null}
      <RecordColumns
        side={
          <>
            {prices.ok ? (
              <Free
                found={found}
                prices={prices.data}
                stock={bins?.ok === true ? bins.data : undefined}
                entityId={activeEntityId}
                readsStock={readsStock}
              />
            ) : null}
            {found.kind === 'items' ? <ItemDetails item={found.record} /> : null}
          </>
        }
      >
        {found.kind === 'kits' ? (
          <KitHolds components={found.record.components} base={PRICES} />
        ) : null}
        <Section title={t('price')}>
          {prices.ok ? (
            <div className="flex flex-col gap-3">
              <OwnLists entityIds={prices.data.ownListEntityIds} companies={companies} />
              <PriceOnLists prices={prices.data} companies={companies} />
            </div>
          ) : (
            <ListFailed
              title={t('failed.prices')}
              detail={t('failed.detail')}
              failure={firstFailure(prices)}
            />
          )}
        </Section>
        <Section title={t('changes.title')}>
          {!changes.ok ? (
            <ListFailed
              title={t('failed.changes')}
              detail={t('failed.detail')}
              failure={firstFailure(changes)}
            />
          ) : changes.data.items.length === 0 ? (
            <EmptyState message={t('changes.empty')} />
          ) : (
            // Drawn afresh once a price is set, so its change stands first.
            <PriceChanges
              key={changes.data.items[0]?.id}
              first={changes.data}
              target={target}
              companies={companies}
            />
          )}
        </Section>
        {found.kind === 'items' && found.record.category === 'pump' ? (
          <PumpCurve
            curve={found.record.curve}
            {...(edits ? { add: <AddCurve item={found.record} /> } : {})}
          />
        ) : null}
      </RecordColumns>
    </Page>
  );
}

function RecordMore({ found }: { found: Found }): ReactNode {
  return found.kind === 'items' ? <ItemMore item={found.record} /> : <KitMore kit={found.record} />;
}

function Free({
  found,
  prices,
  stock,
  entityId,
  readsStock,
}: {
  found: Found;
  prices: PricesOnListsDto;
  stock: StockBalancePageDto | undefined;
  entityId: number | undefined;
  readsStock: boolean;
}) {
  const item = found.kind === 'items' ? found.record : undefined;
  return (
    <FreeToSell
      kind={item === undefined ? 'kit' : 'item'}
      prices={prices}
      bins={stock?.items}
      binsHidden={stock?.hiddenByCount}
      stockPage={
        item?.isStocked === true && readsStock && entityId !== undefined
          ? (`/inventory/stock/${String(entityId)}/${item.id}` as Route)
          : undefined
      }
      chooseCompany={entityId === undefined && readsStock}
    />
  );
}
