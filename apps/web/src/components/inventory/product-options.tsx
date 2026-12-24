'use client';

import type { CustomerProductDto } from '@shakti/contracts';
import type { RadioOption } from '@shakti/ui/radio-field';
import { useTranslations } from 'next-intl';
import { formatDate } from '../../screens/format';

/**
 * A customer's products as choices, each with the last day of its warranty. One a claim cannot be
 * started on is shown with why, and cannot be chosen.
 */
export function useProductOptions(
  products: readonly CustomerProductDto[],
  companies?: Readonly<Record<number, string>>,
): RadioOption<string>[] {
  const t = useTranslations('warranty.products');
  return products.map((product) => {
    const { refusal, warrantyUntil, deliveredOn, openClaim } = product;
    // The words start with a capital where nothing stands before them.
    const first = deliveredOn === null ? 'yes' : 'no';
    const until = warrantyUntil === null ? '' : formatDate(warrantyUntil);
    const why = (): string => {
      switch (refusal) {
        case 'warranty_ended':
          return t('ended', { date: until, first });
        case 'no_warranty':
          return t('noWarranty', { first });
        case 'claim_open':
          return t('claimOpen', { claim: openClaim?.claimNo ?? '', first });
        case null:
          return t('until', { date: until, first });
      }
    };
    return {
      value: product.serialId,
      label: t('name', { item: product.itemName, serial: product.serialNo }),
      detail: [
        ...(deliveredOn === null ? [] : [t('delivered', { date: formatDate(deliveredOn) })]),
        why(),
        ...(companies?.[product.entityId] === undefined ? [] : [companies[product.entityId]]),
      ].join(', '),
      disabled: refusal !== null,
    };
  });
}
