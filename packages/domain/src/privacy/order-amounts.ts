import { hasGrant, type Principal } from '@shakti/contracts';

/**
 * Whether the caller reads no order's amounts, as `sales_orders_read` decides it: they read no lead,
 * and no customer or every customer of the company. Of the seeded people, the Inventory Manager.
 * What would tell them an order's money another way (a message the platform sent, a loan, a
 * delivery's lines) leaves it out by this one answer.
 */
export function readsNoOrderAmounts(principal: Principal): boolean {
  const holds = (key: 'crm.lead.read' | 'crm.account.read', scope: 'own' | 'entity') =>
    hasGrant(principal.permissions, key, scope);
  return (
    !holds('crm.lead.read', 'own') &&
    (holds('crm.account.read', 'entity') || !holds('crm.account.read', 'own'))
  );
}
