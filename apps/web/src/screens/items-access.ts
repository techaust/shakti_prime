import { readsNoOrderAmounts } from '@shakti/domain';
import { notFound, redirect } from 'next/navigation';
import { readCatalogueWrite, type CatalogueWrite } from '../actions/catalogue';
import { readCoversAllCompanies } from '../actions/pricing';
import { navAnyOf, navRequires } from '../nav';
import { companyNames, screenAccess, type ScreenAccess } from './access';
import { CATALOGUE, PRICES, sameUnder } from './prices';
import type { AddressParams } from './sales-lists';

/** Whether the person reads selling prices, as the reads ask it (`checkPriceReader()`). */
const readsPrices = ({ can, principal }: ScreenAccess): boolean =>
  can('pricing.read', 'entity') && !readsNoOrderAmounts(principal);

export interface PricesAccess extends ScreenAccess {
  /** The companies of the request, by their number. */
  companies: Record<number, string>;
  /** Whether the person sets prices and starts and approves lists. */
  setsPrices: boolean;
  /** Whether what they do now is for every company, as a list for all companies needs. */
  forEveryCompany: boolean;
  write: CatalogueWrite;
}

/**
 * Leads whoever keeps the catalogue without reading prices from a page of prices to the same page
 * under `/catalogue`. Whoever does neither finds nothing.
 */
export async function leadKeeperToCatalogue(path = '', params: AddressParams = {}): Promise<void> {
  const screen = await screenAccess();
  if (readsPrices(screen)) return;
  if (!screen.can('catalogue.write', 'entity') || path.startsWith('/lists')) notFound();
  redirect(sameUnder(CATALOGUE, path, params));
}

/** A page of prices, for whoever reads them. */
export async function pricesAccess(path = '', params: AddressParams = {}): Promise<PricesAccess> {
  await leadKeeperToCatalogue(path, params);
  const screen = await screenAccess(navRequires('price-master'));
  const setsPrices = screen.can('pricing.write', 'all');
  const [covers, write] = await Promise.all([
    setsPrices ? readCoversAllCompanies() : undefined,
    readCatalogueWrite(),
  ]);
  const names = companyNames(screen.access);
  return {
    ...screen,
    companies: Object.fromEntries(
      screen.principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
    ),
    setsPrices,
    forEveryCompany: covers?.ok === true && covers.data,
    write: write.ok ? write.data : 'none',
  };
}

/**
 * A page of the catalogue without prices, for whoever keeps it and reads none. Whoever reads prices
 * is led to the same page of Prices and items, with what they searched for.
 */
export async function catalogueAccess(
  path = '',
  params: AddressParams = {},
): Promise<ScreenAccess & { write: CatalogueWrite }> {
  const screen = await screenAccess(navRequires('catalogue'));
  if (readsPrices(screen)) redirect(sameUnder(PRICES, path, params));
  if (!navAnyOf('catalogue').some((g) => screen.can(g.key, g.scope))) notFound();
  const write = await readCatalogueWrite();
  return { ...screen, write: write.ok ? write.data : 'none' };
}
