import type { ChiefCheckKey, HomeWaitingKind, StaffRoleKey } from '@shakti/contracts';
import type { Route } from 'next';
import { DAY_SECTIONS, sectionEntities } from './home';
import { homeListHref, KINDS_OF_SECTION, type HomeReach } from './home-waiting';

// What the morning card says of its checks beside the lines of Home (docs/runs/phase7/vs-home.md
// point 8). Pure, so the page and its tests share it.

export type CountedCheck = Exclude<ChiefCheckKey, 'cash_received'>;

/** The line of Home that counts the same records as a check. */
const LINE_OF_CHECK: Partial<Record<CountedCheck, HomeWaitingKind>> = {
  leads_unassigned: 'leads_without_owner',
  orders_credit_held: 'orders_held',
};

/** Whether a line above the card already says what a check found in a company. */
export function saidAbove(
  check: CountedCheck,
  entityId: number,
  roles: readonly { entityId: number; roleKey: StaffRoleKey }[],
): boolean {
  const kind = LINE_OF_CHECK[check];
  return (
    kind !== undefined &&
    DAY_SECTIONS.some(
      (s) => KINDS_OF_SECTION[s].includes(kind) && sectionEntities(roles, s).includes(entityId),
    )
  );
}

/**
 * Where a check opens: only where the page shows just its records. The quotes and the dispatches
 * have no list of the ones that run out, so those two are said without a link.
 */
export function checkHref(
  check: CountedCheck,
  entityId: number,
  reach: Pick<HomeReach, 'opens'>,
): Route | undefined {
  const kind = LINE_OF_CHECK[check];
  if (kind !== undefined) return homeListHref(kind, { entityId });
  return check === 'vouchers_waiting' && reach.opens(entityId, 'reconciliation')
    ? (`/finance/reconciliation?company=${String(entityId)}` as Route)
    : undefined;
}
