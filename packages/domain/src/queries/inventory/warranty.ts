import {
  DomainError,
  GetWarrantyClaimInput,
  hasGrant,
  WarrantyClaimCostsDto,
  WarrantyClaimDto,
  type WarrantyClaimState,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission, isPerson } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { vendorWait } from './claim-wait';

/**
 * Warranty claims' reads (R3, docs/03-roadmap-appendix/phase3.md §7.5): one claim's page, with
 * `inventory.stock.read` or `inventory.warranty.write` for the company and no cost, and a claim's
 * costs, with `finance.cost.read` only. The lists are in `claim-work.ts`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function readGuard(ctx: Ctx, entityId: number): void {
  assertEntityInScope(ctx.entityIds, entityId);
  const { permissions } = ctx.principal;
  if (
    !hasGrant(permissions, 'inventory.stock.read', 'entity') &&
    !hasGrant(permissions, 'inventory.warranty.write', 'entity')
  ) {
    throw new DomainError('forbidden', 'warranty claims need inventory.stock.read', {});
  }
}

interface ClaimRow {
  id: string;
  entityId: number;
  claimNo: string;
  state: WarrantyClaimState;
  stateChangedAt: string | Date;
  createdAt: string | Date;
  accountId: string;
  accountName: string | null;
  siteId: string | null;
  siteVillage: string | null;
  siteType: string | null;
  itemId: string | null;
  sku: string | null;
  itemName: string | null;
  reportedFault: string;
  vendorId: string | null;
  vendorName: string | null;
  supplierRmaRef: string | null;
  settlement: string | null;
  rejectedReason: string | null;
  raisedBy: string | null;
  serial: SerialJson | null;
  replacement: SerialJson | null;
  supplierSerial: SerialJson | null;
}

interface SerialJson {
  id: string;
  serialNo: string;
  state: string;
  warrantyUntil: string | null;
}

/** A serial of the claim as a JSON object, or null; read under the serials' own policy. */
const serialJson = (column: SQL) => sql`
  (select json_build_object('id', s.id, 'serialNo', s.serial_no, 'state', s.state,
                            'warrantyUntil', s.warranty_until::text)
     from serials s where s.id = ${column})`;

/** A claim's columns with its customer, site, item, vendor and serials, over the alias `c`. */
const CLAIM_SELECT = sql`
  c.id, c.entity_id as "entityId", c.claim_no as "claimNo", c.state,
  c.state_changed_at as "stateChangedAt", c.created_at as "createdAt",
  c.account_id as "accountId", w.name as "accountName",
  c.site_id as "siteId", w.village as "siteVillage", cs.type as "siteType",
  c.item_id as "itemId", i.sku, i.name as "itemName", c.reported_fault as "reportedFault",
  c.vendor_id as "vendorId", v.name as "vendorName", c.supplier_rma_ref as "supplierRmaRef",
  c.settlement, c.rejected_reason as "rejectedReason",
  (select w.display_name from principals w where w.id = c.created_by) as "raisedBy",
  ${serialJson(sql`c.serial_id`)} as serial,
  ${serialJson(sql`c.replacement_serial_id`)} as replacement,
  ${serialJson(sql`c.supplier_serial_id`)} as "supplierSerial"`;

/**
 * Whose the claim is: whoever reads it is told, as on the list; an agent only by the customers' own
 * policies, for `app.warranty_claim_customers()` answers nobody but a person.
 */
const claimJoins = (person: boolean): SQL => sql`
  left join lateral (${
    person
      ? sql`select x.customer_name as name, x.village from app.warranty_claim_customers(array[c.id]) x`
      : sql`select (select a.name from accounts a where a.id = c.account_id) as name,
                   (select y.village from customer_sites y where y.id = c.site_id) as village`
  }) w on true
  left join customer_sites cs on cs.id = c.site_id
  left join items i on i.id = c.item_id
  left join vendors v on v.id = c.vendor_id`;

function toClaimDto(row: ClaimRow, now: Date): WarrantyClaimDto {
  return WarrantyClaimDto.parse({
    id: row.id,
    entityId: row.entityId,
    claimNo: row.claimNo,
    state: row.state,
    stateChangedAt: new Date(row.stateChangedAt).toISOString(),
    createdAt: new Date(row.createdAt).toISOString(),
    account: { id: row.accountId, name: row.accountName },
    // A site the viewer may not read shows as the site, without its details.
    site:
      row.siteId === null ? null : { id: row.siteId, village: row.siteVillage, type: row.siteType },
    item:
      row.itemId === null ? null : { id: row.itemId, sku: row.sku ?? '', name: row.itemName ?? '' },
    serial: row.serial,
    reportedFault: row.reportedFault,
    replacementSerial: row.replacement,
    vendor: row.vendorId === null ? null : { id: row.vendorId, name: row.vendorName ?? '' },
    raisedBy: row.raisedBy,
    supplierRmaRef: row.supplierRmaRef,
    settlement: row.settlement,
    supplierSerial: row.supplierSerial,
    rejectedReason: row.rejectedReason,
    vendorWait: vendorWait(row.state, new Date(row.stateChangedAt), now),
  });
}

// H4: a company's claims in one state, over the alias `c`, for the Inventory home's figure, which
// opens the claims list narrowed to that state (`?state=`).
export function claimInState(state: WarrantyClaimState): SQL {
  return sql`c.state = ${state}`;
}

/** One claim's sheet. */
export async function getWarrantyClaim(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<WarrantyClaimDto> {
  const input = parseQueryInput(GetWarrantyClaimInput, rawInput, 'inventory.warranty.get');
  readGuard(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select ${CLAIM_SELECT}
      from warranty_claims c ${claimJoins(isPerson(ctx.principal))}
     where c.id = ${input.claimId} and c.entity_id = ${input.entityId}`)) as unknown as ClaimRow[];
  if (!row) {
    throw new DomainError('not_found', 'warranty claim not found', {
      reason: 'warranty_claim_missing',
    });
  }
  return toClaimDto(row, now);
}

/** A claim's costs (`finance.cost.read`): the replacement's cost and the supplier's credit. */
export async function readWarrantyClaimCosts(
  ctx: Ctx,
  rawInput: unknown,
): Promise<WarrantyClaimCostsDto> {
  const input = parseQueryInput(GetWarrantyClaimInput, rawInput, 'inventory.warranty.costs');
  assertEntityInScope(ctx.entityIds, input.entityId);
  checkPermission(ctx.principal, 'finance.cost.read', 'entity');
  const [row] = (await ctx.tx.execute(sql`
    select replacement_cost::text as "replacementCost",
           supplier_credit_amount::text as "supplierCreditAmount"
      from warranty_claim_costs
     where claim_id = ${input.claimId} and entity_id = ${input.entityId}`)) as unknown as {
    replacementCost: string | null;
    supplierCreditAmount: string | null;
  }[];
  return WarrantyClaimCostsDto.parse({
    claimId: input.claimId,
    replacementCost: row?.replacementCost ?? null,
    supplierCreditAmount: row?.supplierCreditAmount ?? null,
  });
}
