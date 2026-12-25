import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { getItem, getKit } from '../../actions/catalogue';
import { catalogueAccess } from '../../screens/items-access';
import { CATALOGUE, isId, kindHref, type CatalogueKind } from '../../screens/prices';
import { firstFailure } from '../../screens/result';
import { ListFailed } from '../sales-lists/list-failed';
import { Page } from '../shell/page';
import { GroupNote } from './group-note';
import { ItemDetails } from './item-details';
import { KitHolds } from './kit-holds';
import { AddCurve } from './add-curve';
import { PumpCurve } from './pump-curve';
import { ItemMore, KeepOut, KitMore } from './record-more';
import { EditButton, StoppedBadge, StoppedNote } from './record-parts';

/** One item or one kit for whoever keeps the catalogue and reads no selling price: what it is. */
export async function KeptRecordPage({ kind, id }: { kind: CatalogueKind; id: string }) {
  if (!isId(id)) notFound();
  const { write } = await catalogueAccess(`/${kind}/${id}`);
  const t = await getTranslations('catalogue');
  const back = {
    href: kindHref(CATALOGUE, kind),
    label: t(kind === 'items' ? 'title' : 'views.kits'),
  };
  const found =
    kind === 'items'
      ? { kind, answer: await getItem({ itemId: id }) }
      : { kind, answer: await getKit({ kitId: id }) };
  if (!found.answer.ok) {
    if (/_missing$|^not_found$/.test(found.answer.error)) notFound();
    return (
      <Page title={t(`views.${kind}`)} back={back}>
        <ListFailed
          title={t('failed.record')}
          detail={t('failed.detail')}
          failure={firstFailure(found.answer)}
        />
      </Page>
    );
  }
  const record = found.answer.data;
  const edits = write === 'now' && record.isActive;
  const item = 'curve' in record ? record : undefined;
  return (
    <Page
      title={record.name}
      description={
        item === undefined
          ? t('soldAsSet', { code: record.sku })
          : t('soldBy', { code: record.sku, unit: t(`each.${item.unit}`) })
      }
      back={back}
      badge={<StoppedBadge sold={record.isActive} />}
      width="detail"
      primary={edits && <EditButton base={CATALOGUE} kind={kind} id={id} main />}
      more={edits && (item === undefined ? <KitMore kit={record} /> : <ItemMore item={item} />)}
    >
      {write === 'now' && item?.takenOutByUndo === true ? (
        <KeepOut item={item} />
      ) : (
        <StoppedNote kind={item === undefined ? 'kit' : 'item'} sold={record.isActive} />
      )}
      <GroupNote write={write} />
      {'components' in record ? (
        <KitHolds components={record.components} base={CATALOGUE} />
      ) : (
        <>
          <div className="grid items-start gap-8 lg:grid-cols-2">
            <ItemDetails item={record} />
          </div>
          {record.category === 'pump' ? (
            <PumpCurve
              curve={record.curve}
              {...(edits ? { add: <AddCurve item={record} /> } : {})}
            />
          ) : null}
        </>
      )}
    </Page>
  );
}
