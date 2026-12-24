// Synthetic WhatsApp rows for the suites on real Postgres (docs/03-roadmap-appendix/phase2.md
// §6.1), written with the migrator connection: a company's WhatsApp number, and a customer of the
// company with a contact, a phone and an open lead, owned by a caller in a team. Every customer,
// phone and person is new on each call (the suites never clean the CRM tables), so two calls never
// meet; the company's number is shared, since a company has one active number per channel. Values
// are test data, never copy.
import { newId, type Principal, type RoleKey } from '@shakti/contracts';
import { PIPELINE_SEED, stageId } from '../../seeds/pipelines';
import { asMigrator, createTestPrincipal } from './index';
import { testPhone } from './phone';
import { testTag } from './tag';

/** The company's active WhatsApp number and how Meta names it (`provider_ref`). */
export interface WhatsAppChannelFixture {
  channelId: string;
  phoneNumberId: string;
}

/**
 * The company's active WhatsApp number, given a provider reference when it has none: the one the
 * suites deliver Meta's test messages to.
 */
export async function whatsappChannel(entityId: number): Promise<WhatsAppChannelFixture> {
  const owner = await createTestPrincipal('executive', [entityId]);
  const phoneNumberId = `10900000000${entityId.toString()}`;
  return asMigrator((m) =>
    m.begin(async (tx) => {
      const [current] = await tx<{ id: string; provider_ref: string | null }[]>`
        select id, provider_ref from entity_channels
         where entity_id = ${entityId} and channel = 'whatsapp' and is_active
         for update`;
      if (current) {
        if (current.provider_ref !== null) {
          return { channelId: current.id, phoneNumberId: current.provider_ref };
        }
        await tx`update entity_channels set provider_ref = ${phoneNumberId} where id = ${current.id}`;
        return { channelId: current.id, phoneNumberId };
      }
      const id = newId();
      await tx`insert into entity_channels (id, entity_id, channel, number_e164, provider_ref, created_by)
        values (${id}, ${entityId}, 'whatsapp', ${`+9190000000${entityId.toString().padStart(2, '0')}`},
                ${phoneNumberId}, ${owner.id})`;
      return { channelId: id, phoneNumberId };
    }),
  );
}

/** The chat moved to a number of its company that is out of use. */
export async function onFormerNumber(threadId: string): Promise<void> {
  const channelId = newId();
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const made = await tx`insert into entity_channels
          (id, entity_id, channel, number_e164, provider_ref, is_active, created_by)
        select ${channelId}, t.entity_id, 'whatsapp', ${`+91${testPhone()}`}, ${`former${testTag(12)}`},
               false, t.created_by
          from whatsapp_threads t where t.id = ${threadId} returning id`;
      if (made.length !== 1) throw new Error('no such chat');
      await tx`update whatsapp_threads set channel_id = ${channelId} where id = ${threadId}`;
    }),
  );
}

/** A customer of one company with one number and an open lead, and the caller who owns both. */
export interface WhatsAppCustomerFixture {
  entityId: number;
  owner: Principal;
  teamId: string;
  accountId: string;
  contactId: string;
  phoneId: string;
  /** The customer's number in E.164 (`+91…`) and as WhatsApp names it (`91…`). */
  e164: string;
  waId: string;
  opportunityId: string;
}

/**
 * A new customer of the company, owned with its lead by a new caller of `role` in a new team.
 * `e164` gives the customer a number another customer already holds.
 */
export async function whatsappCustomer(
  entityId: number,
  options: { role?: RoleKey; e164?: string } = {},
): Promise<WhatsAppCustomerFixture> {
  const teamId = newId();
  await asMigrator(
    (m) =>
      m`insert into teams (id, entity_id, name) values (${teamId}, ${entityId}, ${`whatsapp team ${testTag(8)}`})`,
  );
  const owner = await createTestPrincipal(options.role ?? 'tele_caller_cc', [entityId], { teamId });
  const accountId = newId();
  const contactId = newId();
  const phoneId = newId();
  const opportunityId = newId();
  const e164 = options.e164 ?? `+91${testPhone()}`;
  const pipeline = PIPELINE_SEED[0];
  if (!pipeline) throw new Error('pipeline seed missing');
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into contacts (id, name, created_by) values (${contactId}, 'whatsapp contact', ${owner.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
        values (${phoneId}, ${contactId}, ${e164}, true, true, ${owner.id})`;
      await tx`insert into accounts (id, type, name, created_by) values (${accountId}, 'farm', 'whatsapp account', ${owner.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, team_id, created_by)
        values (${newId()}, ${accountId}, ${entityId}, ${owner.id}, ${teamId}, ${owner.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${accountId}, ${contactId}, 'owner', ${owner.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, owner_id, team_id, created_by)
        values (${opportunityId}, ${entityId}, ${accountId}, ${pipeline.id}, ${stageId(1, 1)}, ${owner.id}, ${teamId}, ${owner.id})`;
    }),
  );
  return {
    entityId,
    owner,
    teamId,
    accountId,
    contactId,
    phoneId,
    e164,
    waId: e164.slice(1),
    opportunityId,
  };
}

/**
 * A second chat of the customer's company, on the number in use, last written on `daysAgo` days
 * ago: from the same number, or from a relative's, who agreed to WhatsApp unless told.
 */
export async function secondChat(
  c: Pick<WhatsAppCustomerFixture, 'entityId' | 'accountId' | 'waId' | 'owner'>,
  options: { from: 'same' | 'relative'; daysAgo: number; consent?: boolean; optedOut?: boolean },
): Promise<{ threadId: string; waId: string }> {
  const { channelId } = await whatsappChannel(c.entityId);
  const threadId = newId();
  const e164 = options.from === 'same' ? `+${c.waId}` : `+91${testPhone()}`;
  await asMigrator((m) =>
    m.begin(async (tx) => {
      if (options.from === 'relative') {
        const contactId = newId();
        await tx`insert into contacts (id, name, created_by)
          values (${contactId}, 'whatsapp contact', ${c.owner.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_whatsapp, created_by)
          values (${newId()}, ${contactId}, ${e164}, true, ${c.owner.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${c.accountId}, ${contactId}, 'family', ${c.owner.id})`;
        if (options.consent !== false) {
          await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                         given_at, created_by)
            values (${newId()}, ${contactId}, 'whatsapp', 'service', 'whatsapp_opt_in', 'second-chat',
                    now() - interval '1 day', ${c.owner.id})`;
        }
      }
      await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                                             last_inbound_at, opted_out_at, created_by)
        values (${threadId}, ${c.entityId}, ${channelId}, ${e164.slice(1)}, ${c.accountId},
                now() - make_interval(days => ${options.daysAgo}),
                ${options.optedOut === true ? tx`now()` : null}, ${c.owner.id})`;
    }),
  );
  return { threadId, waId: e164.slice(1) };
}
