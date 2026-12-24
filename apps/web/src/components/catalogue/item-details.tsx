import type { ItemDetailDto } from '@shakti/contracts';
import { Facts } from '@shakti/ui/facts';
import { Section } from '@shakti/ui/section';
import { useTranslations } from 'next-intl';
import { ITEM_SPEC_FIELDS } from '../../screens/catalogue-values';
import { useCatalogueText } from './use-spec-text';

/**
 * What an item is: its category, HSN code and unit, the measures of its category, and its stock and
 * warranty terms (docs/03-roadmap-appendix/phase3.md §6.1).
 */
export function ItemDetails({ item }: { item: ItemDetailDto }) {
  const t = useTranslations('catalogue.item');
  const common = useTranslations('common');
  const text = useCatalogueText();
  const yes = (is: boolean) => common(is ? 'yes' : 'no');
  const months = (value: number | null) =>
    value === null ? common('notSet') : t('months', { count: value });
  const bought =
    item.purchaseUnit === null || item.purchaseUnit === item.unit
      ? t('purchaseUnitSame')
      : t('purchaseUnitHolds', {
          bought: text.quantity(item.purchaseUnit, 1),
          stocked: text.quantity(item.unit, Number(item.purchaseUnitFactor ?? '1')),
        });
  const fact = (id: string, label: string, value: string) => ({ id, label, value });
  return (
    <>
      <Section title={t('details')}>
        <Facts
          items={[
            fact('category', t('category'), text.category(item.category)),
            fact('unit', t('unit'), text.unit(item.unit)),
            fact('hsn', t('hsn'), item.hsn),
            ...ITEM_SPEC_FIELDS[item.category].map((f) => {
              const value = item.specs[f.key];
              return fact(
                f.key,
                text.specLabel(f.key),
                value === undefined ? t('specsMissing') : text.specValue(f.key, value),
              );
            }),
            ...(item.category === 'solar_module'
              ? [
                  fact('dcr', t('dcr'), yes(item.isDcr)),
                  fact('almm', t('almm'), item.almmRef ?? common('notSet')),
                ]
              : []),
          ]}
        />
      </Section>
      <Section title={t('stockHeading')}>
        <Facts
          items={[
            fact('stocked', t('isStocked'), yes(item.isStocked)),
            fact('serial', t('serial'), yes(item.isSerialTracked)),
            ...(item.isSerialTracked
              ? [fact('pattern', t('serialPattern'), item.serialPattern ?? t('anySerial'))]
              : []),
            fact('warranty', t('warrantyMonths'), months(item.warrantyMonths)),
            fact('supplier', t('supplierWarrantyMonths'), months(item.supplierWarrantyMonths)),
            fact('barcode', t('barcode'), item.barcode ?? common('notSet')),
            fact('bought', t('purchaseUnit'), bought),
          ]}
        />
      </Section>
    </>
  );
}
