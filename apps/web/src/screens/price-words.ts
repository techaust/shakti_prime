import type { PriceListDto } from '@shakti/contracts';
import type { useTranslations } from 'next-intl';
import { PRICE_TIER_CODES } from './contract-values';
import { oneOf } from './words';

/** The words of Prices and items, on the server or in the browser. */
export type PriceWords = ReturnType<typeof useTranslations<'priceMaster'>>;

/** A tier's name as staff say it; a tier added later goes by the name it was given. */
export const tierNameOf = (t: PriceWords, tier: { tierCode: string; tierName: string }): string =>
  oneOf(PRICE_TIER_CODES, tier.tierCode) ? t(`tiers.${tier.tierCode}`) : tier.tierName;

/** The tiers as staff name them, Retail first; one added later comes after, by its name. */
export function tiersInOrder<T extends { tierCode: string; tierName: string }>(
  tiers: readonly T[],
): T[] {
  const place = ({ tierCode }: T) =>
    oneOf(PRICE_TIER_CODES, tierCode)
      ? PRICE_TIER_CODES.indexOf(tierCode)
      : PRICE_TIER_CODES.length;
  return tiers.toSorted((a, b) => place(a) - place(b) || a.tierName.localeCompare(b.tierName));
}

/** A price list by its tier and whose it is: "Retail, Shakti Supreme". */
export const listNameOf = (
  t: PriceWords,
  list: Pick<PriceListDto, 'tierCode' | 'tierName' | 'entityId'>,
  companies: Readonly<Record<number, string>>,
): string => t('listName', { tier: tierNameOf(t, list), company: ownerOf(t, list, companies) });

/** Whose a list is: a company's own, or every company's. */
export const ownerOf = (
  t: PriceWords,
  list: { entityId: number | null },
  companies: Readonly<Record<number, string>>,
): string => (list.entityId === null ? undefined : companies[list.entityId]) ?? t('shared');
