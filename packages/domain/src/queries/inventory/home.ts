import {
  InventoryHomeDto,
  ReadInventoryHomeInput,
  type InventoryHomeFigure,
  type Principal,
  CLAIM_FIGURE_STATES,
  COUNT_FIGURE_STATES,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import {
  awaitingApproval,
  purchaseOrderOverdueSql,
  reorderAlert,
} from '../procurement/order-queries';
import { countInState } from './counts';
import { dispatchSection, lapsingDispatchWhere } from './dispatch';
import {
  balanceShown,
  belowReorderFor,
  heldItem,
  noMovementCutoff,
  noMovementSince,
  receivedToday,
} from './reports';
import { claimInState } from './warranty';

/**
 * The Inventory home (H4, docs/03-roadmap-appendix/phase3.md §8.2, PRD RPT-01, brief points 1 to
 * 3): one company's figures, each a count of the list it opens, worked out by that list's own
 * predicate (exported from the list's query module) and read under the viewer's own grants and
 * row security, so H3's blind count leaves a counter's counted shelves out here as on the lists.
 * Counts only: no value, for anyone. The screen asks only for the figures of the lists the viewer
 * opens; a figure not asked for is absent, never zero. One statement, one scalar count a figure.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Each figure's count, for one company, as a scalar select. */
function figureSql(
  principal: Principal,
  figure: InventoryHomeFigure,
  entityId: number,
  now: Date,
): SQL {
  const count = (from: SQL, where: SQL) => sql`(select count(*)::int from ${from} where ${where})`;
  switch (figure) {
    case 'toPick':
      return count(
        sql`dispatches d`,
        sql`d.entity_id = ${entityId} and ${dispatchSection('to_pick', now)}`,
      );
    case 'ready':
      return count(
        sql`dispatches d`,
        sql`d.entity_id = ${entityId} and ${dispatchSection('ready', now)}`,
      );
    case 'ewayLapsing':
      return count(
        sql`dispatches d`,
        sql`d.entity_id = ${entityId} and ${lapsingDispatchWhere(now)}`,
      );
    case 'reorderAlerts':
      return count(sql`purchase_orders p`, sql`p.entity_id = ${entityId} and ${reorderAlert}`);
    case 'awaitingApproval':
      return count(sql`purchase_orders p`, sql`p.entity_id = ${entityId} and ${awaitingApproval}`);
    case 'overdueOrders':
      return count(
        sql`purchase_orders p`,
        sql`p.entity_id = ${entityId} and ${purchaseOrderOverdueSql(now)}`,
      );
    case 'receiptsToday':
      return count(sql`goods_receipts r`, sql`r.entity_id = ${entityId} and ${receivedToday(now)}`);
    case 'countsOpen':
    case 'countsCounting':
    case 'countsInReview':
      return count(
        sql`stock_counts c`,
        sql`c.entity_id = ${entityId} and ${countInState(COUNT_FIGURE_STATES[figure])}`,
      );
    case 'claimsRaised':
    case 'claimsSerialIdentified':
    case 'claimsReplacementIssued':
    case 'supplierClaims':
      return count(
        sql`warranty_claims c`,
        sql`c.entity_id = ${entityId} and ${claimInState(CLAIM_FIGURE_STATES[figure])}`,
      );
    case 'belowReorder':
      return count(
        sql`reorder_rules rr`,
        sql`rr.entity_id = ${entityId} and ${belowReorderFor(principal)}`,
      );
    case 'noMovement':
      return count(
        sql`items i`,
        sql`${heldItem(entityId)} and ${noMovementSince(entityId, noMovementCutoff(now))}`,
      );
    case 'inQuarantine':
      // Report 1's rows at the quarantine bins: an item at a hub.
      return sql`(select count(*)::int from (
        select 1 from stock_balances b join bins bn on bn.id = b.bin_id
         where b.entity_id = ${entityId} and ${balanceShown({ binKind: 'quarantine' })}
         group by b.item_id, b.warehouse_id) q)`;
  }
}

/** `inventory.home.read`: one company's figures, those asked for, with `inventory.stock.read`. */
export async function readInventoryHome(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<InventoryHomeDto> {
  const input = parseQueryInput(ReadInventoryHomeInput, rawInput, 'inventory.home.read');
  assertEntityInScope(ctx.entityIds, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const figures = [...new Set(input.figures)];
  const columns = sql.join(
    figures.map(
      (f) => sql`${figureSql(ctx.principal, f, input.entityId, now)} as ${sql.identifier(f)}`,
    ),
    sql`, `,
  );
  const [row] = (await ctx.tx.execute(sql`
    select ${columns},
           app.stock_count_hides(${input.entityId}::smallint, null::uuid) as "hiddenByCount"`)) as unknown as (Record<
    string,
    number
  > & { hiddenByCount: boolean })[];
  return InventoryHomeDto.parse({
    entityId: input.entityId,
    figures: Object.fromEntries(figures.map((f) => [f, row?.[f] ?? 0])),
    hiddenByCount: row?.hiddenByCount === true,
  });
}
