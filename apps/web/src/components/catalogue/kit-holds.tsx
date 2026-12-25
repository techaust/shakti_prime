import type { KitDetailDto } from '@shakti/contracts';
import { StatusBadge } from '@shakti/ui';
import { PlainTable } from '@shakti/ui/plain-table';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { recordHref, type ItemsBase } from '../../screens/prices';
import { RecordLink } from './record-link';
import { useCatalogueText } from './use-spec-text';

/** What a kit holds: each item with how many of it, and which are no longer sold. */
export function KitHolds({
  components,
  base,
}: {
  components: KitDetailDto['components'];
  base: ItemsBase;
}) {
  const t = useTranslations('catalogue');
  const text = useCatalogueText();
  return (
    <Section title={t('kit.componentsHeading')}>
      <PlainTable
        caption={t('kit.componentsCaption')}
        rows={components}
        rowKey={(c) => c.itemId}
        columns={[
          {
            id: 'name',
            header: t('columns.name'),
            primary: true,
            cell: (c) => (
              <>
                <RecordLink
                  href={recordHref(base, 'items', c.itemId)}
                  name={c.name}
                  under={c.sku}
                />
                {c.itemActive ? null : (
                  <StatusBadge tone="warning">{t('kit.itemGone')}</StatusBadge>
                )}
              </>
            ),
          },
          {
            id: 'category',
            header: t('columns.category'),
            phoneLabel: null,
            cell: (c) => text.category(c.category),
          },
          {
            id: 'qty',
            header: t('kit.quantity'),
            phoneLabel: null,
            align: 'end',
            numeric: true,
            cell: (c) => text.quantity(c.unit, Number(c.qty)),
          },
        ]}
      />
    </Section>
  );
}
