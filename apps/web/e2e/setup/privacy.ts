// DP1's privacy journey fixtures (`e2e/privacy.spec.ts`), written by the seed on the host as the
// table owner: per project, a customer of company 1 with one person and a phone, whose cases the
// Executive logs; and a customer whose person the Executive erases, made again once a run has
// erased them (an erased person's name is empty, so the new one is the only one found). Every
// name and number is a test value. DP1b: that customer has a rooftop project under PM Surya Ghar
// with its subsidy application, which the erasure keeps and names with its reason. A third customer
// has another merged into it, which its person's erasure says it takes along. A fourth has two people
// and two notes nothing shows to be either's (fu-erase-own), with a file the tele-caller uploaded and
// never filed, which only they can see; the Executive chooses about each. A fifth has an order under way, which its
// person's erasure waits for; a sixth had one, cancelled since, so its case can be finished.
// The customer who is erased has a WhatsApp chat with messages both ways and a reply an assistant
// drafted in it (fu-erase-assistants): the words go, and the chat then says so. One more person's
// phone somebody on another customer has too, with a chat on it that is on neither: it is asked about.
import { AGENT_PRINCIPAL_IDS, newId } from '@shakti/contracts';
import { asMigrator, PIPELINE_SEED, stageId, tierId } from '@shakti/db/testing';
import {
  PRIVACY_JOURNEY,
  PRIVACY_NUMBER_CHAT,
  PROJECTS,
  privacyJourneyOf,
  privacySharedNotes,
} from '../support/users';

type Sql = Parameters<Parameters<typeof asMigrator>[0]>[0];

const ENTITY = PRIVACY_JOURNEY.entityId;

/**
 * DP1b: a dispatched rooftop order of the customer, its project and the project's subsidy
 * application, numbered afresh for each customer made. Written with the guards set aside, as J4's
 * subsidy fixtures are, since no command writes them in one go.
 */
async function addSubsidyProject(m: Sql, account: string, by: string): Promise<void> {
  const site = newId();
  const order = newId();
  const project = newId();
  const n = order.replaceAll('-', '').slice(-8);
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
      values (${site}, ${account}, 'rooftop', 'Journey privacy village', 'Jaipur', ${by})`;
    await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
               tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
               tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${ENTITY}, ${`JRN/SO/2098-99/${n}`}, '2098-99', ${account}, 'farm', ${site},
              ${tierId('retail')}, '08', 'intra', 'dispatched', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
    await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id, site_id,
               segment, scheme, flow, owner_id, created_by)
      values (${project}, ${ENTITY}, ${`JRN/PRJ/2098-99/${n}`}, '2098-99', ${order}, ${account}, ${site},
              'residential_rooftop', 'pm_surya_ghar', 'surya_ghar', ${by}, ${by})`;
    await tx`insert into subsidy_applications (id, entity_id, project_id, state, discom, created_by)
      values (${newId()}, ${ENTITY}, ${project}, 'survey', 'Journey electricity company', ${by})`;
  });
}

/**
 * A chat with the person, both ways, and a reply an assistant drafted in Shadow, long ago so that no
 * figure of the assistants' record counts it. Written as it stands, past the guards of a new message.
 */
export async function addChat(
  m: Sql,
  who: { account: string; phone: string; person: string },
  by: string,
): Promise<void> {
  const [thread, run] = [newId(), newId()];
  const agent = AGENT_PRINCIPAL_IDS['agent:concierge'];
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, contact_phone_id,
                                           last_inbound_at, created_by)
      select ${thread}, ${ENTITY}, c.id, ${who.phone.slice(1)}, ${who.account}, p.id, now() - interval '3 days', ${by}
        from entity_channels c, contact_phones p
       where c.entity_id = ${ENTITY} and c.channel = 'whatsapp' and c.is_active and p.e164 = ${who.phone}`;
    await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                            body_masked, created_at)
      values (${newId()}, ${ENTITY}, ${thread}, 'inbound', 'text', ${`wamid.e2e.${newId()}`},
              ${`This is ${who.person}. When will the pump come?`}, now() - interval '3 days')`;
    await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status,
                                            sent_by, created_at)
      values (${newId()}, ${ENTITY}, ${thread}, 'outbound', 'text',
              ${`Namaste ${who.person}, it comes on Friday.`}, 'read', ${by}, now() - interval '2 days')`;
    await tx`insert into agent_runs (id, entity_id, agent, principal_id, purpose, action_type, outcome,
                                     request_id, created_at)
      values (${run}, ${ENTITY}, 'agent:concierge', ${agent}, 'whatsapp_reply', 'messaging.reply.send',
              'shadowed', ${run}, '2001-01-01')`;
    await tx`insert into agent_actions (id, entity_id, run_id, agent, action_type, input_json, autonomy,
                                        state, created_by, created_at)
      values (${newId()}, ${ENTITY}, ${run}, 'agent:concierge', 'messaging.reply.send',
              ${tx.json({ entityId: ENTITY, threadId: thread, accountId: who.account, body: `Dear ${who.person}` })},
              'shadow', 'shadowed', ${agent}, '2001-01-01')`;
  });
}

/**
 * A person of another customer with the same number, and a chat on it that is matched to neither
 * customer. Old enough to stand below every chat a picture shows.
 */
export async function addNumberChat(
  m: Sql,
  phone: string,
  other: string,
  by: string,
): Promise<void> {
  const [account, contact, thread] = [newId(), newId(), newId()];
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${`${other} farm`}, ${by})`;
    await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
      values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
    await tx`insert into contacts (id, name, created_by) values (${contact}, ${other}, ${by})`;
    await tx`insert into account_contacts (account_id, contact_id, role, created_by)
      values (${account}, ${contact}, 'owner', ${by})`;
    await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
      values (${newId()}, ${contact}, ${phone}, true, ${by})`;
    await tx`delete from whatsapp_messages x using whatsapp_threads t
      where t.id = x.thread_id and t.wa_id = ${phone.slice(1)}`;
    await tx`delete from whatsapp_threads where wa_id = ${phone.slice(1)}`;
    await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, last_inbound_at, created_at, created_by)
      select ${thread}, ${ENTITY}, c.id, ${phone.slice(1)}, now() - interval '200 days',
             now() - interval '200 days', ${by}
        from entity_channels c where c.entity_id = ${ENTITY} and c.channel = 'whatsapp' and c.is_active`;
    await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id,
                                            body_masked, created_at)
      values (${newId()}, ${ENTITY}, ${thread}, 'inbound', 'text', ${`wamid.e2e.${newId()}`},
              ${PRIVACY_NUMBER_CHAT}, now() - interval '200 days')`;
  });
}

/** A customer with nothing of its own left, merged into this one, as `crm.customer.merge` leaves it. */
async function addMergedCustomer(m: Sql, kept: string, name: string, by: string): Promise<void> {
  const merged = newId();
  await m.begin(async (tx) => {
    await tx`insert into accounts (id, type, name, archived_at, created_by)
      values (${merged}, 'farm', ${name}, now(), ${by})`;
    await tx`insert into customer_merges (id, entity_id, kept_account_id, merged_account_id, moved_json,
                                          created_by)
      values (${newId()}, ${ENTITY}, ${kept}, ${merged}, ${tx.json({ contacts: [], leads: [] })}, ${by})`;
  });
}

/**
 * A second person on the customer and two notes typed since, with a lead of its own: on a customer
 * two people share nothing shows whose the notes and the lead are.
 */
async function addFamily(
  m: Sql,
  account: string,
  other: { name: string; phone: string },
  notes: readonly string[],
  by: string,
  uploader?: string,
): Promise<void> {
  const contact = newId();
  await m`insert into contacts (id, name, created_by) values (${contact}, ${other.name}, ${by})`;
  await m`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'family', ${by})`;
  await m`delete from contact_phones where e164 = ${other.phone}`;
  await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${other.phone}, true, ${by})`;
  await m`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
          values (${newId()}, ${ENTITY}, ${account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${by})`;
  for (const body of notes) {
    await m`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
            values (${newId()}, ${ENTITY}, ${account}, 'note', ${by}, ${body})`;
  }
  if (uploader === undefined) return;
  const file = newId();
  await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status,
                             account_id, created_by)
          values (${file}, ${ENTITY}, 'customer_document', 'local', ${`${String(ENTITY)}/customer_document/${file}`},
                  'Journey paper.pdf', 'application/pdf', 10, ${'e'.repeat(64)}, 'ready', ${account}, ${uploader})`;
}

/** A confirmed order of the customer with nothing sent, invoiced or paid: it is under way. */
async function addOpenOrder(m: Sql, account: string, by: string): Promise<void> {
  const site = newId();
  const order = newId();
  const n = order.replaceAll('-', '').slice(-8);
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into customer_sites (id, account_id, type, village, district, created_by)
      values (${site}, ${account}, 'borewell', 'Journey order village', 'Jaipur', ${by})`;
    await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, site_id,
               tier_id, place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst,
               tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${ENTITY}, ${`JRW/SO/2098-99/${n}`}, '2098-99', ${account}, 'farm', ${site},
              ${tierId('retail')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
  });
}

async function ensurePerson(
  m: Sql,
  farm: string,
  person: string,
  phone: string,
  by: string,
  extra?:
    | 'subsidy'
    | 'merged'
    | 'order'
    | { sameNumber: string }
    | { other: string; phone: string; notes: readonly string[]; uploader?: string },
): Promise<void> {
  const [found] = await m<{ account: string; projects: number }[]>`
    select ac.account_id as account,
           (select count(*)::int from projects p where p.account_id = ac.account_id) as projects
      from contacts c join account_contacts ac on ac.contact_id = c.id
     where c.name = ${person} limit 1`;
  if (found) {
    // A person made before DP1b's journey had a project is given one.
    if (extra === 'subsidy' && found.projects === 0) await addSubsidyProject(m, found.account, by);
    return;
  }
  const account = newId();
  const contact = newId();
  await m`insert into accounts (id, type, name, created_by) values (${account}, 'farm', ${farm}, ${by})`;
  await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
  await m`insert into contacts (id, name, created_by) values (${contact}, ${person}, ${by})`;
  await m`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${by})`;
  // A number no earlier run's erased person still holds: the erasure removed theirs.
  await m`delete from contact_phones where e164 = ${phone}`;
  await m`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${contact}, ${phone}, true, ${by})`;
  if (extra === 'subsidy') {
    await addSubsidyProject(m, account, by);
    await addChat(m, { account, phone, person }, by);
  }
  if (extra === 'merged') await addMergedCustomer(m, account, `${farm} before`, by);
  if (extra === 'order') await addOpenOrder(m, account, by);
  if (typeof extra === 'object' && 'sameNumber' in extra) {
    await addNumberChat(m, phone, extra.sameNumber, by);
  } else if (typeof extra === 'object') {
    const { other, phone: theirs, notes, uploader } = extra;
    await addFamily(m, account, { name: other, phone: theirs }, notes, by, uploader);
  }
}

/**
 * An erasure whose order was cancelled since, as the erasure and the notice scan leave it: the
 * person is gone, and the customer's name waits to be erased. Made again once a run finished it.
 */
async function ensureReadyCase(m: Sql, farm: string, by: string): Promise<void> {
  const [found] = await m`select 1 from accounts where name = ${farm} limit 1`;
  if (found) return;
  const [account, contact, order, request] = [newId(), newId(), newId(), newId()];
  const orderNo = `JRC/SO/2098-99/${order.replaceAll('-', '').slice(-8)}`;
  const today = m`(now() at time zone 'Asia/Kolkata')::date`;
  await m`insert into accounts (id, type, name, erasure_reached_at, created_by)
          values (${account}, 'farm', ${farm}, now(), ${by})`;
  await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${newId()}, ${account}, ${ENTITY}, ${by}, ${by})`;
  await m`insert into contacts (id, name, archived_at, created_by) values (${contact}, '', now(), ${by})`;
  await m.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type,
               tier_id, place_of_supply_state, supply_kind, state, cancel_reason, subtotal, cgst, sgst, igst,
               tax_total, round_off, grand_total, confirmed_at, confirmed_by, created_by)
      values (${order}, ${ENTITY}, ${orderNo}, '2098-99', ${account}, 'farm', ${tierId('retail')}, '08',
              'intra', 'cancelled', 'Not needed', 0, 0, 0, 0, 0, 0, 0, now(), ${by}, ${by})`;
  });
  const reach = {
    at: new Date().toISOString(),
    full: [account],
    people: [contact],
    ...Object.fromEntries(
      ['shared', 'own', 'kept', 'near', 'keptChats', 'keptCalls', 'theirs'].map((k) => [k, []]),
    ),
  };
  const erasure = {
    erased: { people: 1, phones: 1 },
    kept: [{ record: 'audit_trail', count: 1, reason: 'audit_trail' }],
    waiting: [{ record: 'customer', count: 1, orderId: order, orderNo }],
    reach,
  };
  await m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
            received_on, due_on, state, handled_by, erased_at, erasure_json, ready_at, created_by)
          values (${request}, ${ENTITY}, 'erasure', 'contact', ${contact}, 'Asked by letter to be forgotten',
                  ${today}, ${today} + 30, 'in_progress', ${by}, now(), ${m.json(erasure)}, now(), ${by})`;
  await m`insert into privacy_request_items (id, entity_id, request_id, kind, record_id, order_id, created_by)
          values (${newId()}, ${ENTITY}, ${request}, 'customer', ${account}, ${order}, ${by})`;
}

/** Makes the privacy fixtures. */
export async function ensurePrivacyJourneys(
  executiveId: string,
  teleCallerId: string,
): Promise<void> {
  await asMigrator(async (m) => {
    for (const [i, project] of PROJECTS.entries()) {
      const j = privacyJourneyOf(project);
      await ensurePerson(m, j.farm, j.person, `+9198700001${String(i)}0`, executiveId);
      await ensurePerson(
        m,
        j.eraseFarm,
        j.erasePerson,
        `+9198700001${String(i)}1`,
        executiveId,
        'subsidy',
      );
      await ensurePerson(
        m,
        j.joinedFarm,
        j.joinedPerson,
        `+9198700001${String(i)}2`,
        executiveId,
        'merged',
      );
      await ensurePerson(m, j.sharedFarm, j.sharedPerson, `+9198700001${String(i)}3`, executiveId, {
        other: j.sharedOther,
        phone: `+9198700001${String(i)}4`,
        notes: privacySharedNotes(j.sharedPerson),
        uploader: teleCallerId,
      });
      await ensurePerson(
        m,
        j.orderFarm,
        j.orderPerson,
        `+9198700001${String(i)}5`,
        executiveId,
        'order',
      );
      await ensureReadyCase(m, j.readyFarm, executiveId);
      await ensurePerson(m, j.numberFarm, j.numberPerson, `+9198700001${String(i)}6`, executiveId, {
        sameNumber: j.numberOther,
      });
    }
    // RCREF's officer, always the same, and none for Shakti Motor Pumps.
    const { officer, contactCompany, noOfficerCompany } = PRIVACY_JOURNEY;
    await m`insert into privacy_contacts (entity_id, name, email, phone, created_by)
            values (${contactCompany.entityId}, ${officer.name}, ${officer.email}, ${officer.phone}, ${executiveId})
            on conflict (entity_id) do update
              set name = excluded.name, email = excluded.email, phone = excluded.phone`;
    await m`delete from privacy_contacts where entity_id = ${noOfficerCompany.entityId}`;
    // An erasure in hand, for the General Manager to read, once.
    const { readFarm, readPerson, readNote } = PRIVACY_JOURNEY;
    await ensurePerson(m, readFarm, readPerson, '+919870000190', executiveId, {
      other: `${readPerson}'s son`,
      phone: '+919870000191',
      notes: [readNote],
    });
    await m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
              received_on, due_on, state, handled_by, created_by)
            select ${newId()}, ${ENTITY}, 'erasure', 'contact', c.id, 'Asked by letter to be forgotten',
                   (now() at time zone 'Asia/Kolkata')::date,
                   (now() at time zone 'Asia/Kolkata')::date + 30, 'in_progress', ${executiveId}, ${executiveId}
              from contacts c where c.name = ${readPerson}
               and not exists (select 1 from privacy_requests r where r.contact_id = c.id)`;
    // A case of company 1 for the General Manager to read, once.
    const reader = privacyJourneyOf('desktop-light');
    const [found] = await m<{ id: string }[]>`
      select r.id from privacy_requests r join contacts c on c.id = r.contact_id
       where r.entity_id = ${ENTITY} and c.name = ${reader.person} and r.kind = 'grievance' limit 1`;
    if (!found) {
      // Received today in India, whose day turns at 18:30 UTC (`current_date` is the UTC day).
      await m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                received_on, due_on, state, created_by)
              select ${newId()}, ${ENTITY}, 'grievance', 'contact', c.id, 'Too many calls in a week',
                     (now() at time zone 'Asia/Kolkata')::date,
                     (now() at time zone 'Asia/Kolkata')::date + 30, 'received', ${executiveId}
                from contacts c where c.name = ${reader.person} limit 1`;
    }
  });
}
