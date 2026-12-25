import {
  CustomerHeaderDto,
  CustomerOpenDto,
  CustomerPeopleDto,
  CustomerSalesDto,
  LoadCustomerInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { callOptOut } from '../calls/consent';
import { parseQueryInput } from '../parse-input';
import { customerErasureWaits } from '../privacy/privacy';
import {
  consentsOf,
  contactsWith,
  customerIn,
  customerRights,
  leadsWith,
  openTasksWith,
  salesWith,
  sitesOf,
  tagsFor,
  tierNameOf,
  type CustomerHere,
} from './customer-parts';
import { customerFacts, openWorkWith, workDetails } from './customer-work';
import { checkCustomerRead } from './customers';
import { customersOf } from './list-leads';

/*
 * A customer's page (`/customers/[accountId]`, vs-customers point 13), a view at a time, so that a
 * view reads its own part alone. The request is the one of `customerScope()`. Every part answers
 * `account_missing` for a customer the caller cannot read in the company, and refuses an agent. The
 * history is `listTimeline()`, and the papers, the loans and the projects are read where they were.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The things that are open which the page names; a customer with more is rare. */
const WORK_SHOWN = 50;

async function customerFor(
  ctx: Ctx,
  rawInput: unknown,
  query: string,
): Promise<{ here: CustomerHere; otherEntityIds: number[] }> {
  const input = parseQueryInput(LoadCustomerInput, rawInput, query);
  checkCustomerRead(ctx);
  return customerIn(ctx, input);
}

/** What stands above every view: who they are, who looks after them, how to call them. */
export async function loadCustomerHeader(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CustomerHeaderDto> {
  const { here, otherEntityIds } = await customerFor(ctx, rawInput, 'crm.customer.header');
  const { id, name, type } = here.account;
  // One transaction answers one statement at a time, so these run in turn.
  const sites = await sitesOf(ctx, id);
  const { entityId } = here;
  const { open, openCount, callBlock, callLeadId } = (
    await customerFacts(ctx, [{ accountId: id, entityId }], now)
  )(id, entityId);
  return CustomerHeaderDto.parse({
    accountId: id,
    entityId,
    otherEntityIds,
    name,
    type,
    village: villageOf(sites),
    owner: here.ownerId === null ? null : { id: here.ownerId, name: here.ownerName },
    open,
    openCount,
    callBlock,
    callLeadId,
    erasureWaits: await customerErasureWaits(ctx.tx, id),
    ...(await customerRights(ctx, here)),
  });
}

/** Open now: their leads, orders, projects and tasks that wait, with who to call and where. */
export async function loadCustomerOpen(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<CustomerOpenDto> {
  const { here } = await customerFor(ctx, rawInput, 'crm.customer.open');
  const { id } = here.account;
  // One transaction answers one statement at a time, so these run in turn.
  const work = await openWorkWith(ctx, { accountId: id, entityId: here.entityId }, WORK_SHOWN);
  const details = await workDetails(ctx, work, now);
  const customer = (await customersOf(ctx, [id])).get(id);
  const sites = await sitesOf(ctx, id);
  return CustomerOpenDto.parse({
    work: work.flatMap((w) => details.get(w.id) ?? []),
    tasks: await openTasksWith(ctx, here),
    contact:
      customer?.contact == null
        ? null
        : { ...customer.contact, phoneLast4: customer.phone?.slice(-4) ?? null },
    site: sites[0] ?? null,
    leads: await leadsWith(ctx, here),
  });
}

/** Quotes and orders; orders alone, without a price, for whoever dispatches them. */
export async function loadCustomerSales(ctx: Ctx, rawInput: unknown): Promise<CustomerSalesDto> {
  const { here } = await customerFor(ctx, rawInput, 'crm.customer.sales');
  return CustomerSalesDto.parse(await salesWith(ctx, here));
}

/** People and places, what they agreed to, and the customer's details with the leads' tags. */
export async function loadCustomerPeople(ctx: Ctx, rawInput: unknown): Promise<CustomerPeopleDto> {
  const { here } = await customerFor(ctx, rawInput, 'crm.customer.people');
  const { id, gstin, billingStateCode, tierId } = here.account;
  // One transaction answers one statement at a time, so these run in turn.
  const leads = await leadsWith(ctx, here);
  return CustomerPeopleDto.parse({
    contacts: await contactsWith(ctx, id),
    callOptOut: await callOptOut(ctx.tx, id),
    sites: await sitesOf(ctx, id),
    consents: await consentsOf(ctx, id),
    details: { gstin, billingStateCode, tierId, tierName: tierNameOf(ctx, here) },
    leads: leads.map(({ id: leadId, pipelineName, village, createdAt, tags }) => ({
      id: leadId,
      pipelineName,
      village,
      createdAt,
      tags,
    })),
    tags: await tagsFor(ctx, here.entityId),
  });
}

/** The village of the customer's first place, as the customers list has it. */
const villageOf = (sites: readonly { village: string | null }[]): string | null =>
  sites[0]?.village ?? null;
