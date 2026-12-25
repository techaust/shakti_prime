import type { Route } from 'next';

// Where the screens of buying are, on their own so that a link to one carries nothing else with it.

/** Buying › Purchase orders. */
export const PURCHASES_PATH = '/procurement/orders' as Route;

/** An order's page; `edit` and `receive` are pages under it, `send` its question already open. */
export function purchaseHref(id: string, to?: 'edit' | 'receive' | 'send'): Route {
  const page = `/procurement/orders/${id}`;
  return to === undefined ? page : to === 'send' ? `${page}?ask=send` : `${page}/${to}`;
}

/** Buying › Vendors. */
export const VENDORS_PATH = '/procurement/vendors' as Route;

/** A vendor's page. */
export function vendorHref(vendorId: string): Route {
  return `/procurement/vendors/${vendorId}` as Route;
}
