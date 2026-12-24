import { DomainError, LeadPeopleDto, LeadPeopleInput } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission, isAgent } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

/**
 * Whom to ask for on a lead, the one place that says it: the person the lead names
 * (`opportunities.contact_id`, who asked), else the customer's Owner standing in. The queue, the
 * call bar, the number shown, the dial plan and the leads list all go by it, so the name, the
 * language and the number are always one person's: a person without a number has none here, never
 * the Owner's. Which numbers may be called is not decided here (`app.dial_facts()`).
 *
 * The joins that put that person (`person`) and their main number (`person_phone`) beside a lead
 * read as `o`. One Owner a customer and one main number a person (unique indexes), so a lead is
 * never repeated; one whose person or number is not recorded still comes back. Written as a `case`
 * on purpose: Postgres may look a contact up by its key under row security only by an
 * expression it knows to leak nothing, and `coalesce()` or a subselect is not one, so either
 * would read every contact the caller sees.
 */
export const PERSON_TO_ASK_FOR = sql`
      left join account_contacts owner on owner.account_id = o.account_id and owner.role = 'owner'
      left join contacts person
        on person.id = case when o.contact_id is null then owner.contact_id else o.contact_id end
      left join contact_phones person_phone
        on person_phone.contact_id = person.id and person_phone.is_primary`;

/** The number a lead is called on, read under the caller's policies. */
export async function numberToCall(
  ctx: Pick<RequestContext, 'tx'>,
  opportunityId: string,
): Promise<{ id: string; e164: string }> {
  const [row] = (await ctx.tx.execute(sql`
    select person_phone.id, person_phone.e164
      from opportunities o
      ${PERSON_TO_ASK_FOR}
     where o.id = ${opportunityId}::uuid`)) as unknown as {
    id: string | null;
    e164: string | null;
  }[];
  if (!row?.id || !row.e164) {
    throw new DomainError('not_found', 'the person to ask for has no main number', {
      reason: 'dial_number_missing',
    });
  }
  return { id: row.id, e164: row.e164 };
}

/**
 * The people "Who asked?" offers for a lead (`crm.lead.person.set`): the customer's, under the
 * caller's own policies, the Owner first, each with the last four digits of their main number, and
 * whom the lead names now. One whose details were erased has no name and is not offered. For people
 * only, as the choice is.
 */
export async function leadPeople(
  ctx: Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>,
  rawInput: unknown,
): Promise<LeadPeopleDto> {
  const input = parseQueryInput(LeadPeopleInput, rawInput, 'crm.lead.person.choices');
  if (isAgent(ctx.principal)) {
    throw new DomainError('forbidden', 'who asked is said by people, not agents', {
      reason: 'people_only',
    });
  }
  checkPermission(ctx.principal, 'crm.lead.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const rows = (await ctx.tx.execute(sql`
    select o.contact_id as named, c.id, c.name, ac.role, right(n.e164, 4) as last4
      from opportunities o
      left join account_contacts ac on ac.account_id = o.account_id
      left join contacts c on c.id = ac.contact_id and c.archived_at is null and c.name <> ''
      left join contact_phones n on n.contact_id = c.id and n.is_primary
     where o.id = ${input.opportunityId}::uuid and o.entity_id = ${input.entityId}::smallint
       and o.archived_at is null
     order by ac.role <> 'owner', c.name, c.id`)) as unknown as {
    named: string | null;
    id: string | null;
    name: string | null;
    role: string | null;
    last4: string | null;
  }[];
  if (rows.length === 0) {
    throw new DomainError('not_found', `lead ${input.opportunityId} is not visible`, {
      reason: 'lead_missing',
    });
  }
  return LeadPeopleDto.parse({
    contactId: rows[0]?.named ?? null,
    people: rows.flatMap((r) =>
      r.id === null ? [] : [{ id: r.id, name: r.name, role: r.role, phoneLast4: r.last4 }],
    ),
  });
}
