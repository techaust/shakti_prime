import { DomainError, type Principal } from '@shakti/contracts';
import { asMigrator, asPrincipal } from '@shakti/db/testing';
import type { AnyCommand } from '../src/command/define-command';
import { istCalendarDate } from '../src/numbering/financial-year';
import { priceListState } from '../src/queries/pricing/list-state';
import { readPriceSheet } from '../src/queries/pricing/price-sheet';
import { projectPeople } from '../src/queries/projects/project-people';
import { contactNow, customerNow, tierNow } from './as-just-read';

// A press on a page that was opened just now, for the tests of a command's other rules: `seen` is
// what stands as the press is made. The tests of `seen` itself read the page first and give their
// own (`readBefore()`, `expectHeldToPage()`).

type Input = Record<string, unknown>;

interface ListRow {
  effectiveFrom: string;
  effectiveTo: string | null;
  approvedAt: Date | null;
  archivedAt: Date | null;
}

async function stateOf(priceListId: unknown, now: Date) {
  const [list] = await asMigrator(
    (m) => m<ListRow[]>`
      select effective_from::text as "effectiveFrom", effective_to::text as "effectiveTo",
             approved_at as "approvedAt", archived_at as "archivedAt"
        from price_lists where id = ${String(priceListId)}`,
  );
  // One that is not there, as a page of it would have been opened.
  return list === undefined ? 'draft' : priceListState(list, istCalendarDate(now));
}

const page: Readonly<
  Record<string, (input: Input, person: Principal, now: Date) => Promise<unknown>>
> = {
  'pricing.price.set': async ({ priceListId, itemId, kitId }, _person, now) => {
    const target = String(itemId ?? kitId);
    const [row] = await asMigrator(
      (m) => m<{ price: string }[]>`
        select price::text from price_list_items
         where price_list_id = ${String(priceListId)} and coalesce(item_id, kit_id) = ${target}`,
    );
    return { state: await stateOf(priceListId, now), price: row?.price ?? null };
  },
  'pricing.list.archive': async ({ priceListId }, _person, now) => ({
    state: await stateOf(priceListId, now),
  }),
  'pricing.list.approve': async ({ priceListId }, person, now) => {
    try {
      const sheet = await asPrincipal(person, (ctx) =>
        readPriceSheet(
          ctx,
          { priceListId: String(priceListId), view: 'not_priced', limit: 1 },
          now,
        ),
      );
      return { notPriced: sheet.counts?.not_priced ?? 0, setByOthers: sheet.setByOthers ?? [] };
    } catch (e) {
      // Somebody who may not open the page: the command says so by itself.
      if (e instanceof DomainError) return { notPriced: 0, setByOthers: [] };
      throw e;
    }
  },
  'sales.dealer_terms.set': async ({ entityId, accountId }) => {
    const [terms] = await asMigrator(
      (m) => m`
        select credit_limit::text as "creditLimit", credit_days as "creditDays" from dealer_terms
         where entity_id = ${Number(entityId)} and account_id = ${String(accountId)}
         order by created_at desc, id desc limit 1`,
    );
    return terms ?? { creditLimit: null, creditDays: null };
  },
  'catalogue.kit.update': async ({ kitId, sku, name }) => {
    const [kit] = await asMigrator(
      (m) => m<{ sku: string; name: string }[]>`
        select sku, name from kits where id = ${String(kitId)}`,
    );
    const components = await asMigrator(
      (m) => m`
        select i.id as "itemId", i.sku, i.name, i.unit, kc.qty::text
          from kit_components kc join items i on i.id = kc.item_id
         where kc.kit_id = ${String(kitId)}`,
    );
    return { sku: kit?.sku ?? sku, name: kit?.name ?? name, components: [...components] };
  },
  'projects.project.assign': async ({ projectId }, person) => {
    const [project] = await asMigrator(
      (m) => m<{ id: string; ownerId: string | null }[]>`
        select id, owner_id as "ownerId" from projects where id = ${String(projectId)}`,
    );
    return project === undefined
      ? { owner: null, people: [] }
      : asPrincipal(person, (ctx) => projectPeople(ctx, project));
  },
  'projects.subsidy.application.update': async ({ projectId }) => {
    const [details] = await asMigrator(
      (m) => m`
        select portal_application_no as "portalApplicationNo", consumer_no as "consumerNo", discom,
               sanctioned_load_kw::text as "sanctionedLoadKw",
               load_enhancement_required as "loadEnhancementRequired",
               registered_on::text as "registeredOn",
               feasibility_approved_on::text as "feasibilityApprovedOn",
               net_meter_installed_on::text as "netMeterInstalledOn",
               inspected_on::text as "inspectedOn"
          from subsidy_applications where project_id = ${String(projectId)}`,
    );
    return details;
  },
  'projects.subsidy.gate.approve': async ({ gateId }) => {
    const [gate] = await asMigrator(
      (m) => m<{ submittedAt: Date | null }[]>`
        select submitted_at as "submittedAt" from subsidy_gates where id = ${String(gateId)}`,
    );
    return { submittedAt: gate?.submittedAt?.toISOString() ?? null };
  },
  'crm.commission_rule.set': async ({ partnerId }) => {
    const [openRule] = await asMigrator(
      (m) => m`
        select basis, amount::text, effective_from::text as "effectiveFrom" from commission_rules
         where partner_id is not distinct from ${typeof partnerId === 'string' ? partnerId : null}::uuid
           and archived_at is null and effective_to is null`,
    );
    return { openRule: openRule ?? null };
  },
  'crm.account.update': ({ accountId }) => customerNow(accountId),
  'crm.account.tier.set': ({ accountId }) => tierNow(accountId),
  'crm.contact.update': ({ contactId }) => contactNow(contactId),
  'catalogue.pump_curve.set': async ({ itemId }) => ({
    curve: [
      ...(await asMigrator(
        (m) => m`
          select flow_lph::text as "flowLph", head_m::text as "headM" from pump_curves
           where item_id = ${String(itemId)} order by flow_lph`,
      )),
    ],
  }),
};

/** The input with what its page shows now, for the commands that ask for it; any other as it is. */
export async function asShown(
  person: Principal,
  command: AnyCommand,
  input: unknown,
  now = new Date(),
): Promise<unknown> {
  const facts = page[command.name];
  if (facts === undefined || 'seen' in (input as Input)) return input;
  return { ...(input as Input), seen: await facts(input as Input, person, now) };
}
