import { SoldOrdersInput, SoldWarrantyDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission, checkPerson } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { soldScope } from '../projects/sold';

/**
 * The warranty of the orders a person sold (docs/runs/phase7/fu-seller-sees.md): what was delivered
 * on them, so what a claim can be raised for, and the claims that name one of them with where each
 * stands. `app.sold_warranty_goods()` and `app.sold_warranty_claims()` decide the orders; neither
 * answers a serial, a supplier, a reason or a cost (`inventory.warranty.raise`).
 */
export async function readSoldWarranty(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<SoldWarrantyDto> {
  const input = parseQueryInput(SoldOrdersInput, rawInput, 'inventory.warranty.sold');
  checkPerson(ctx.principal, 'inventory.warranty.sold');
  checkPermission(ctx.principal, 'inventory.warranty.raise', 'own');
  assertEntityInScope(ctx.entityIds, input.entityId);
  const goods = await ctx.tx.execute(
    sql`select g.order_id as "orderId", g.so_no as "soNo", g.item_id as "itemId", g.name,
               g.delivered_on::text as "deliveredOn", g.claim_waits as "claimWaits"
          from app.sold_warranty_goods(${soldScope(input)}) g`,
  );
  const claims = await ctx.tx.execute(
    sql`select c.claim_no as "claimNo", c.order_id as "orderId", c.so_no as "soNo", c.product,
               c.fault, c.raised_on::text as "raisedOn", c.standing
          from app.sold_warranty_claims(${soldScope(input)}) c`,
  );
  return SoldWarrantyDto.parse({ goods: [...goods], claims: [...claims] });
}
