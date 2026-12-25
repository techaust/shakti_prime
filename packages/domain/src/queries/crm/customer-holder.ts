import { CustomerHolderDto, LoadCustomerHolderInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/**
 * The colleague who looks after a customer the reader may not change, by name and nothing about the
 * customer: what the person who qualified a lead is told once the handover gave it on, as the lead
 * itself is not theirs to read any more. `app.enquiry_holder()` answers it for whoever may add an
 * enquiry, as New lead does (`crm.enquiry.route`); it is `app_user`'s to run, so the caller names
 * that pool.
 */
export async function loadCustomerHolder(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  rawInput: unknown,
): Promise<CustomerHolderDto> {
  const { entityId, accountId } = parseQueryInput(
    LoadCustomerHolderInput,
    rawInput,
    'crm.customer.holder',
  );
  checkPermission(ctx.principal, 'crm.lead.write', 'own');
  checkPermission(ctx.principal, 'crm.account.write', 'own');
  const [holder] = (await ctx.tx.execute(
    sql`select owner_name from app.enquiry_holder(${entityId}::smallint, ${accountId}::uuid, null)`,
  )) as unknown as { owner_name: string }[];
  return CustomerHolderDto.parse({ name: holder?.owner_name ?? null });
}
