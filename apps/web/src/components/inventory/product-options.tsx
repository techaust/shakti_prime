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
    const why = (): string => {
      switch (refusal) {
        case 'warranty_ended':
          return t('ended', { date: warrantyUntil === null ? '' : formatDate(warrantyUntil) });
        case 'no_warranty':
          return t('noWarranty');
        case 'claim_open':
          return t('claimOpen', { claim: openClaim?.claimNo ?? '' });
        case null:
          return t('until', { date: warrantyUntil === null ? '' : formatDate(warrantyUntil) });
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
