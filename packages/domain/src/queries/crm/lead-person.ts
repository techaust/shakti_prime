import { DomainError } from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';

/**
 * Whom to ask for on a lead, the one place that says it: the person the lead names
 * (`opportunities.contact_id`, who asked), else the customer's Owner standing in. The queue, the
 * call bar, the number shown, the dial plan and the leads list all go by it, so the name, the
 * language and the number are always one person's: a person without a number has none here, never
 * the Owner's. Which numbers may be called is not decided here (`app.dial_facts()`).
 *
 * The contact's id for the lead of the row it is read beside, for a join on `contacts.id`.
 */
function askForSql(lead: { contactId: SQL; accountId: SQL }): SQL {
  return sql`coalesce(${lead.contactId}, (
    select ac.contact_id from account_contacts ac
     where ac.account_id = ${lead.accountId} and ac.role = 'owner'))`;
}

/**
 * The joins that put that person (`person`) and their main number (`person_phone`) beside a lead
 * read as `o`. One Owner a customer and one main number a person (unique indexes), so a lead is
 * never repeated; one whose person or number is not recorded still comes back.
 */
export const PERSON_TO_ASK_FOR = sql`
      left join contacts person
        on person.id = ${askForSql({ contactId: sql`o.contact_id`, accountId: sql`o.account_id` })}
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

/** The same id for a query built on the tables themselves. */
export const personToAskFor = (): SQL =>
  askForSql({
    contactId: sql`${schema.opportunities.contactId}`,
    accountId: sql`${schema.opportunities.accountId}`,
  });
