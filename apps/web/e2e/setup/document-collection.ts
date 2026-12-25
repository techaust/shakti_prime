// J7's document journeys (`e2e/document-collection.spec.ts`), written by the seed on the host as
// the table owner, afresh each run with fixed ids: company 1's approved template for asking for
// documents; per journey project a customer with a number, a WhatsApp chat on company 1's number
// and a service consent, a confirmed order and its project run by the Project Manager, with the
// journeys' own Field Engineer on it, an ask for the survey's papers made earlier, and three photos
// the customer sent back, taken in, masked and left for a person: the first as a bill the
// classifier was not sure of, the second as a paper the ask did not name, the third as a photo of
// the site, sure enough to be filed were the trial off. Each masked copy is a test picture in the
// journeys' store. Runs after the WhatsApp journeys, which set company 1's number.
import { SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, tierId } from '@shakti/db/testing';
import { createHash } from 'node:crypto';
import { fileStore } from '../../src/files/store';
import { solidPng } from '../support/png';
import { DOCUMENT_COLLECTION_JOURNEY, PROJECTS } from '../support/users';

const P = '0199e2e0-0000-7000-8000-0000000e';
const id = (n: number): string => `${P}${n.toString(16).padStart(4, '0')}`;

/** The day the fixtures are stamped with, so no screenshot shows the day the seed ran. */
const SEEDED_AT = '2026-04-01T10:00:00+05:30';

/** What the customer sent back, in the order it is checked. */
const PAPERS = [
  { kind: 'electricity_bill', confidence: 0.62, reason: 'low_confidence', colour: [235, 235, 220] },
  { kind: 'agreement', confidence: 0.91, reason: 'kind_not_requested', colour: [210, 220, 235] },
  { kind: 'site_photo', confidence: 0.97, reason: 'trial', colour: [215, 230, 210] },
] as const;

export async function ensureDocumentCollectionJourneys(people: {
  executive: string;
  projectManager: string;
  engineer: string;
}): Promise<void> {
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the document journeys');
  const e = DOCUMENT_COLLECTION_JOURNEY.entityId;
  const like = `${P}%`;
  const pictures = PROJECTS.flatMap((_, k) =>
    PAPERS.map((paper, n) => ({
      fileId: id(0x0500 + k * 16 + n),
      bytes: solidPng(240, 160, paper.colour),
    })),
  );
  // The bytes again on every run: the local store may have been cleared since.
  for (const p of pictures) {
    await store.put(`${String(e)}/customer_document/${p.fileId}.png`, p.bytes, 'image/png');
  }
  await asMigrator((m) =>
    m.begin(async (tx) => {
      const projects = tx`select id from projects where id::text like ${like}`;
      await tx`delete from document_intakes where project_id in (${projects})`;
      await tx`delete from document_requests where project_id in (${projects})`;
      await tx`delete from documents where account_id::text like ${like}`;
      await tx`delete from project_assignments where project_id in (${projects})`;
      await tx`set local session_replication_role = replica`;
      await tx`delete from project_milestones where project_id in (${projects})`;
      await tx`set local session_replication_role = origin`;
      await tx`delete from projects where id::text like ${like}`;
      await tx`delete from sales_orders where id::text like ${like}`;
      await tx`alter table whatsapp_messages disable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_messages where thread_id::text like ${like}`;
      await tx`alter table whatsapp_messages enable trigger whatsapp_messages_guard`;
      await tx`delete from whatsapp_threads where id::text like ${like}`;
      await tx`delete from files where id::text like ${like}`;
      const [channel] = await tx<{ id: string }[]>`
        select id from entity_channels
         where entity_id = ${e} and channel = 'whatsapp' and is_active limit 1`;
      if (channel === undefined) throw new Error('company 1 has no WhatsApp number');
      const t = DOCUMENT_COLLECTION_JOURNEY.template;
      await tx`insert into whatsapp_templates (id, entity_id, name, label, category, status, purpose,
                                               params, created_by)
        select ${id(0x0001)}, ${e}, ${t.name}, ${t.label}, 'utility', 'approved',
               'documents_requested', '["documents"]'::jsonb, ${people.executive}
         where not exists (select 1 from whatsapp_templates
                            where entity_id = ${e} and purpose = 'documents_requested')`;
      for (const [k, name] of PROJECTS.entries()) {
        const journey = DOCUMENT_COLLECTION_JOURNEY.projects[name];
        const n = (offset: number) => id(0x0100 + k * 16 + offset);
        const [account, contact, phone, order, project, thread, request] = [
          n(0),
          n(1),
          n(2),
          n(3),
          n(4),
          n(5),
          n(6),
        ];
        await tx`insert into accounts (id, type, name, created_by, created_at, updated_at)
          values (${account}, 'household', ${journey.customer}, ${people.projectManager},
                  ${SEEDED_AT}, ${SEEDED_AT})
          on conflict (id) do nothing`;
        await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
          values (${account}, ${account}, ${e}, ${people.projectManager}, ${people.projectManager})
          on conflict (account_id, entity_id) do nothing`;
        await tx`insert into contacts (id, name, created_by)
          values (${contact}, ${journey.customer}, ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, is_whatsapp, created_by)
          values (${phone}, ${contact}, ${journey.phone}, true, true, ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${account}, ${contact}, 'owner', ${people.projectManager})
          on conflict do nothing`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version,
                                       given_at, created_by)
          values (${n(7)}, ${contact}, 'whatsapp', 'service', 'whatsapp_opt_in', 'v1', ${SEEDED_AT},
                  ${people.projectManager})
          on conflict (id) do nothing`;
        await tx`insert into sales_orders (id, entity_id, so_no, fy, account_id, account_type, tier_id,
                   place_of_supply_state, supply_kind, state, subtotal, cgst, sgst, igst, tax_total,
                   round_off, grand_total, confirmed_at, confirmed_by, created_by)
          values (${order}, ${e}, ${`JWD/SO/2026-27/000${String(k + 1)}`}, '2026-27', ${account},
                  'household', ${tierId('dealer')}, '08', 'intra', 'confirmed', 0, 0, 0, 0, 0, 0, 0,
                  ${SEEDED_AT}, ${people.projectManager}, ${people.projectManager})`;
        await tx`insert into projects (id, entity_id, project_no, fy, sales_order_id, account_id,
                   segment, scheme, flow, owner_id, created_by, created_at, updated_at)
          values (${project}, ${e}, ${journey.projectNo}, '2026-27', ${order}, ${account},
                  'residential_rooftop', 'none', 'standard', ${people.projectManager},
                  ${people.projectManager}, ${SEEDED_AT}, ${SEEDED_AT})`;
        await tx`insert into project_assignments (id, entity_id, project_id, person_id, created_by)
          values (${n(11)}, ${e}, ${project}, ${people.engineer}, ${people.projectManager})`;
        // At its survey, whose papers the ask named.
        await tx`insert into project_milestones (id, entity_id, project_id, position, key, title) values
          (${n(9)}, ${e}, ${project}, 1, 'survey', null),
          (${n(10)}, ${e}, ${project}, 2, 'handover', null)`;
        await tx`insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id,
                   contact_phone_id, last_inbound_at, created_by)
          values (${thread}, ${e}, ${channel.id}, ${journey.phone.slice(1)}, ${account}, ${phone},
                  ${SEEDED_AT}, ${people.projectManager})`;
        await tx`insert into document_requests (id, entity_id, project_id, account_id, step_key,
                   requirement_keys, requested_on, requested_at, requested_by, send_outcome,
                   thread_id, message_id, sent_at)
          values (${request}, ${e}, ${project}, ${account}, 'survey',
                  array['electricity_bill', 'identity_proof', 'site_photos'], '2026-04-01',
                  ${SEEDED_AT}, ${people.projectManager}, 'queued', ${thread}, ${n(8)}, ${SEEDED_AT})`;
        for (const [i, waiting] of PAPERS.entries()) {
          const picture = pictures[k * PAPERS.length + i];
          if (picture === undefined) throw new Error('no picture');
          const source = id(0x0400 + k * 16 + i);
          const message = id(0x0300 + k * 16 + i);
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                     sha256, status, scan_result, created_by)
            values (${source}, ${e}, 'whatsapp_media', ${store.bucket},
                    ${`${String(e)}/whatsapp_media/${source}.png`}, 'photo.png', 'image/png',
                    ${picture.bytes.length},
                    ${createHash('sha256').update(picture.bytes).digest('hex')}, 'ready',
                    ${tx.json({ verdict: 'not_scanned', sanitising: 'masked', regionsMasked: 0 })},
                    ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
          await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind,
                     provider_message_id, file_id, created_at)
            values (${message}, ${e}, ${thread}, 'inbound', 'media', ${`wamid.e2e.${message}`},
                    ${source}, ${SEEDED_AT})`;
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                     sha256, status, scan_result, account_id, created_by)
            values (${picture.fileId}, ${e}, 'customer_document', ${store.bucket},
                    ${`${String(e)}/customer_document/${picture.fileId}.png`},
                    'whatsapp-document.png', 'image/png', ${picture.bytes.length},
                    ${createHash('sha256').update(picture.bytes).digest('hex')}, 'ready',
                    ${tx.json({
                      verdict: 'not_scanned',
                      sanitising: 'masked',
                      regionsMasked: 0,
                      lastFour: { aadhaar: [], bankAccount: [] },
                    })},
                    ${account}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
          await tx`insert into document_intakes (id, entity_id, request_id, project_id, account_id,
                     thread_id, message_id, source_file_id, state, sender_is_customer, scan_clean,
                     masked_file_id, suggested_kind, confidence, classified_at, review_reason,
                     created_by, created_at, updated_at)
            values (${id(0x0600 + k * 16 + i)}, ${e}, ${request}, ${project}, ${account}, ${thread},
                    ${message}, ${source}, 'masked', true, true, ${picture.fileId}, ${waiting.kind},
                    ${waiting.confidence}, ${SEEDED_AT}, ${waiting.reason},
                    ${SYSTEM_WORKERS_PRINCIPAL_ID}, ${SEEDED_AT}, ${SEEDED_AT})`;
        }
      }
    }),
  );
}
