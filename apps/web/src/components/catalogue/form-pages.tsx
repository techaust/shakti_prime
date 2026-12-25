import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DrawnFor } from '../shell/drawn-for';
import { getItem, getKit, type CatalogueWrite } from '../../actions/catalogue';
import { catalogueAccess, pricesAccess } from '../../screens/items-access';
import {
  isId,
  kindHref,
  PRICES,
  recordHref,
  type CatalogueKind,
  type ItemsBase,
} from '../../screens/prices';
import { firstFailure } from '../../screens/result';
import { ListFailed } from '../sales-lists/list-failed';
import { Page } from '../shell/page';
import { GroupNote } from './group-note';
import { ItemForm } from './item-form';
import { KitForm } from './kit-form';

/** Whether the person changes the catalogue now, on the pages that are theirs. */
async function writeOn(base: ItemsBase, path: string): Promise<CatalogueWrite> {
  const { write } = await (base === PRICES ? pricesAccess(path) : catalogueAccess(path));
  if (write === 'none') notFound();
  return write;
}

/** Why there is no form: what every company shares is changed for every company at once. */
async function NotNow({
  base,
  kind,
  write,
  record,
}: {
  base: ItemsBase;
  kind: CatalogueKind;
  write: CatalogueWrite;
  /** What would be edited; left out where one would be added. */
  record?: { id: string; name: string };
}) {
  const t = await getTranslations('catalogue');
  const form = kind === 'items' ? 'itemForm' : 'kitForm';
  return (
    <Page
      title={
        record === undefined
          ? t(`${form}.createTitle`)
          : t(`${form}.editTitle`, { name: record.name })
      }
      width="form"
      back={
        record === undefined
          ? { href: kindHref(base, kind), label: t(`views.${kind}`) }
          : { href: recordHref(base, kind, record.id), label: record.name }
      }
    >
      <GroupNote write={write} />
    </Page>
  );
}

/** Add an item, or add a kit. */
export async function NewRecordPage({ base, kind }: { base: ItemsBase; kind: CatalogueKind }) {
  const write = await writeOn(base, `/${kind}/new`);
  if (write !== 'now') return <NotNow base={base} kind={kind} write={write} />;
  return kind === 'items' ? (
    <DrawnFor>
      <ItemForm base={base} />
    </DrawnFor>
  ) : (
    <DrawnFor>
      <KitForm base={base} />
    </DrawnFor>
  );
}

/** Edit an item's details, or a kit. What is no longer sold is not changed. */
export async function EditRecordPage({
  base,
  kind,
  id,
}: {
  base: ItemsBase;
  kind: CatalogueKind;
  id: string;
}) {
  if (!isId(id)) notFound();
  const write = await writeOn(base, `/${kind}/${id}/edit`);
  const answer = kind === 'items' ? await getItem({ itemId: id }) : await getKit({ kitId: id });
  if (!answer.ok) {
    if (/_missing$|^not_found$/.test(answer.error)) notFound();
    const t = await getTranslations('catalogue');
    return (
      <Page
        title={t(`views.${kind}`)}
        width="form"
        back={{ href: recordHref(base, kind, id), label: t(`views.${kind}`) }}
      >
        <ListFailed
          title={t('failed.record')}
          detail={t('failed.detail')}
          failure={firstFailure(answer)}
        />
      </Page>
    );
  }
  const record = answer.data;
  if (!record.isActive) notFound();
  if (write !== 'now') return <NotNow base={base} kind={kind} write={write} record={record} />;
  return 'components' in record ? (
    <DrawnFor>
      <KitForm base={base} kit={record} />
    </DrawnFor>
  ) : (
    <DrawnFor>
      <ItemForm base={base} item={record} />
    </DrawnFor>
  );
}
