import { hasGrant, type ExtendAuthority, type Principal } from '@shakti/contracts';

/** The grant a person extends a hold with: the Inventory Manager's, else the General Manager's. */
function extendAuthorityOf(principal: Principal): ExtendAuthority | null {
  if (hasGrant(principal.permissions, 'inventory.stock.adjust', 'entity')) return 'stock';
  if (hasGrant(principal.permissions, 'sales.order.cancel', 'entity')) return 'order';
  return null;
}

/** What the reader may do beside the order itself, by their grants in its company. */
export function orderReachOf(principal: Principal) {
  const holds = (key: Parameters<typeof hasGrant>[1], scope: 'own' | 'entity') =>
    hasGrant(principal.permissions, key, scope);
  return {
    readsStock: holds('inventory.stock.read', 'entity'),
    canAdjust: holds('inventory.stock.adjust', 'entity'),
    sendsGoods: holds('inventory.dispatch.write', 'entity'),
    readsPayments: holds('finance.read', 'own'),
    recordsPayments: holds('finance.payment.write', 'entity'),
    extendAuthority: extendAuthorityOf(principal),
  };
}
