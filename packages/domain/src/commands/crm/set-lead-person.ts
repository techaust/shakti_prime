import {
  DomainError,
  LeadPersonSeenSchema,
  LeadPersonSetDto,
  SetLeadPersonInput,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { holdLeadCustomer } from '../../crm/hold-customer';
import { leadPeople } from '../../queries/crm/lead-person';
import { heldByColleague, lockNewNumber } from './create-lead';
import { lockOpportunity, requireEntity } from './opportunity-shared';

/** What `app.set_lead_person()` answers. */
interface PersonSet {
  outcome: 'set' | 'not_theirs' | 'known_name' | 'has_number' | 'held_by_other';
  person: string | null;
  person_before: string | null;
  not_sent: number;
  /** The entries of the enquiries nobody could name that this answers. */
  answers: string[] | null;
}

/** The refusals of `app.set_lead_person()` that the form can put right, as errors. */
const REFUSED = {
  not_theirs: ['not_found', 'contact_missing'],
  known_name: ['conflict', 'lead_person_known'],
  has_number: ['conflict', 'lead_person_has_number'],
} as const;

/**
 * `crm.lead.person.set` (the lead's word of 24-12-2026): who asked on a lead, said by whoever may
 * work it ("Who asked?" on the lead). One of the customer's people, with a number when they have
 * none, or a new person of the customer, through `app.set_lead_person()`, since no request role may
 * change whom a lead names. From then on that person is asked for on every screen and told of the
 * lead's quotes, orders and visits; a WhatsApp message still on its way to another number is not
 * sent, and the answer says how many were stopped. An enquiry nobody could name is answered only when
 * the function says so (`answers`): one under this very name, or the one that made a lead which named
 * nobody; naming the person already there, or adding a number, answers none, and what was asked stays
 * somebody else's (`app.lead_asked()`). The history keeps who was named before and, as a
 * note in the same step, why. The audit row keeps ids only: no name, number or reason, which an
 * erasure could not find there. It replaces whom the question showed as named (`seen`) and nobody
 * else. For people only: an agent may not say who a person is.
 */
export const setLeadPerson = defineCommand({
  name: 'crm.lead.person.set',
  permission: 'crm.lead.write',
  minScope: 'own',
  peopleOnly: true,
  input: SetLeadPersonInput,
  output: LeadPersonSetDto,
  auditFields: ['personAdded', 'numberAdded', 'notSent'],
  auditInput: ({ entityId, opportunityId, person }) => ({
    entityId,
    opportunityId,
    person:
      person.kind === 'known'
        ? { kind: person.kind, contactId: person.contactId }
        : { kind: person.kind },
  }),
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const { person } = input;
    // The number before the customer and the customer before the lead, as the lead form holds them.
    if (person.phone !== undefined) await lockNewNumber(ctx.tx, person.phone, input.entityId);
    await holdLeadCustomer(ctx, input);
    const lead = await lockOpportunity(ctx, input);
    // By nobody: a join, its undoing and an erasure change whom a lead names without their maker.
    const { contactId, people } = await leadPeople(ctx, {
      entityId: lead.entityId,
      opportunityId: lead.id,
    });
    const named = people.find((one) => one.id === contactId);
    const now = { askedBy: named === undefined ? null : { id: named.id, name: named.name } };
    await assertAsRead(ctx, { seen: input.seen, now, dto: LeadPersonSeenSchema, by: {} });
    const [set] = (await ctx.tx.execute(
      sql`select outcome, person, person_before, not_sent, to_jsonb(answers) as answers
            from app.set_lead_person(${lead.entityId}::smallint, ${lead.id}::uuid,
                   ${person.kind === 'known' ? person.contactId : null}::uuid,
                   ${person.kind === 'new' ? person.name : null}::text,
                   ${person.kind === 'new' ? person.role : null}::text,
                   ${person.phone ?? null}::text)`,
    )) as unknown as PersonSet[];
    if (set?.outcome === 'held_by_other') throw heldByColleague();
    if (set?.outcome !== 'set' || set.person === null) {
      const refused = set === undefined || set.outcome === 'set' ? 'not_theirs' : set.outcome;
      const [code, reason] = REFUSED[refused];
      throw new DomainError(code, `the person of lead ${lead.id} was not set`, { reason });
    }
    const added = { personAdded: person.kind === 'new', numberAdded: person.phone !== undefined };
    const about = { accountId: lead.accountId, opportunityId: lead.id, entityId: lead.entityId };
    await ctx.activity({
      ...about,
      type: 'person_set',
      payload: {
        contactId: set.person,
        personBefore: set.person_before,
        ...added,
        notSent: set.not_sent,
        // One value, as every value of an entry is; an entry without it answers nothing.
        ...((set.answers ?? []).length === 0 ? {} : { answers: set.answers?.join(',') }),
      },
    });
    await ctx.activity({
      ...about,
      type: 'note',
      payload: { reasonFor: 'person_set' },
      body: input.reason,
    });
    ctx.audit({
      aggregateType: 'opportunity',
      aggregateId: lead.id,
      entityId: lead.entityId,
      before: { contactId: set.person_before },
      after: { contactId: set.person, ...added, notSent: set.not_sent },
    });
    return {
      entityId: lead.entityId,
      opportunityId: lead.id,
      contactId: set.person,
      notSent: set.not_sent,
    };
  },
});
