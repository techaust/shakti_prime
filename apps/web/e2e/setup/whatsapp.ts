import { newId, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { asMigrator, principalFor } from '@shakti/db/testing';
import {
  executeCommand,
  expireWhatsAppMedia,
  noteWhatsAppVideo,
  recordInboundWhatsApp,
  recordWhatsAppTemplateStatus,
  registerWhatsAppTemplate,
  setEntityChannel,
} from '@shakti/domain';
import { createHash } from 'node:crypto';
import { fileStore } from '../../src/files/store';
import { PROJECTS, SNAPSHOT_COMPANY, WHATSAPP } from '../support/users';

/**
 * W2: a photo the customer sent more than three years ago (docs/03-roadmap-appendix/phase2.md
 * §11), recorded as the platform records it, its file attached as `messaging.media.attach` leaves
 * it, then removed by the retention job's own command, so the message keeps its caption and the
 * file's summary. No bytes are stored: the journeys' store never held them.
 */
async function removedPhoto(entityId: 1 | 3, waId: string): Promise<void> {
  const workers = principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const recorded = await executeCommand(workers, { entityIds: [entityId] }, recordInboundWhatsApp, {
    phoneNumberId: WHATSAPP.numbers[entityId].phoneNumberId,
    waId,
    providerMessageId: `wamid.e2e.${newId()}`,
    kind: 'media',
    body: WHATSAPP.snapshot.removedPhotoCaption,
    buttonPayload: null,
    sentAt: new Date(Date.now() - (3 * 365 + 40) * 86_400_000).toISOString(),
    handledBy: 'people',
  });
  const fileId = newId();
  const key = `${String(entityId)}/whatsapp_media/${fileId}.jpg`;
  await asMigrator(async (m) => {
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                               status, created_by)
            values (${fileId}, ${entityId}, 'whatsapp_media', 'local', ${key}, ${`${fileId}.jpg`},
                    'image/jpeg', 245760, ${'0'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
    await m`update whatsapp_messages set file_id = ${fileId} where id = ${recorded.messageId}`;
  });
  await executeCommand(workers, { entityIds: [entityId] }, expireWhatsAppMedia, {
    entityId,
    messageIds: [recorded.messageId],
  });
}

/** One second of a plain tone as an Ogg of Opus, made by ffmpeg: no one's voice. */
const TONE_OGG = Buffer.from(
  'T2dnUwACAAAAAAAAAAA5Q12sAAAAAAzJzywBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAADlDXawB' +
    'AAAA+Saa1wE+T3B1c1RhZ3MNAAAATGF2ZjYwLjE2LjEwMAEAAAAdAAAAZW5jb2Rlcj1MYXZjNjAuMzEuMTAyIGxp' +
    'Ym9wdXNPZ2dTAACAuwAAAAAAADlDXawCAAAAQSXLGzINFg8QEBEQDxAPERAREBEQDhAPDg4PDQwPDA8ODw0LDgsN' +
    'Dg0ODA4NDA0LDA0PDAsODQiDbYLQHP3qSf4BP8AIpxqlq/ryRdNu5zt1esUQ7swv0LzgCKE40Hcyqmb2hFSc8N5o' +
    'CKE40HcrKhl5daFlQTz3lgihONB3L0eNZh1NI5K/LoAIoUzAPermmYzz1v7Mjh1SIAihONB3Mqpb8L0Iu7OA5zkI' +
    'oTjQdy9Hhx4RTzTp4uAIoTjQdy9HeV7QnDo8p7VYCKE40Hcyql6UYWT2itpsCKFIA0bVUnNh1Uh0dtfHAooIoTjQ' +
    'dzKqVkffFc+dZoMUCKEvEORd+8G/7xtet5e3OvwIoTjQdzKqVz8obDL0gUI5CKE40Hcyql5St1qxecK3doAIoUgD' +
    'RtVSfVs4ntdLlSWUCKE4zvwGRj22cSpXA4AIoTjQdzKqW+stzm8LIoc8CKE40Hcyqla9XaihJMJoCKE40Hcyql6P' +
    '9gbomcAIoUgDRtVSXFiwuUgHEAihUX2NGnXWBenuGp824AihONB3MqpeTa9L/PAIoouEr3qyfsDyKLAIooEu/AIz' +
    'GDbFOfdegdgIoouEseWzIO1uCMAIoouEsbsCkIazPpDf1JwIoouEseWzIO2DVrcE8Aiii4Sx5bMg7W49hGQ0QAii' +
    'gS78AjMYNsU58qAIOpRFnjEwaULfsAg6kQainmgRgd+LH0nACDqURZ4xOKr1nc4IOpRFnjEwvuWJE9eCCDqURZ4v' +
    'MaewLpd9BkAIOpRFni8cdexha+rkCDqRBqKeaBXNgo8vgQgIOpRFnjE4qPg1q4gIOpRFnjEwwrmG3FmnwAg6lEWe' +
    'LzF0WXLTh+gIOpRFni8lprm2AsAIOpEGop5nPo4Ig8HgCDqURZ4xPM7ai+AIOpRFnjEwR4HPHWwIOpRFni8xReu+' +
    'l1vcCDqURZ4vG/0mW0EHb56ACDqRBqKedb+8J+faCDqURZ4xOJtflKwIOpRFnjEwxy4pEZDW8wg6lEWeLzFzc56Q' +
    'pEZPZ2dTAAS4vAAAAAAAADlDXawDAAAAqRQQbQEPCAY6fkI3rwSqvFrLDYuc',
  'base64',
);

/**
 * A voice note from a customer of company 1 (messages.spec.ts), recorded as the platform records
 * it, its bytes in the journeys' store and its file as the checks leave one that passed.
 */
async function voiceNote(waId: string): Promise<void> {
  const store = fileStore();
  if (store === undefined) throw new Error('no local file store for the voice note');
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const recorded = await executeCommand(workers, { entityIds: [1] }, recordInboundWhatsApp, {
    phoneNumberId: WHATSAPP.numbers[1].phoneNumberId,
    waId,
    providerMessageId: `wamid.e2e.${newId()}`,
    kind: 'media',
    body: null,
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'people',
  });
  const fileId = newId();
  const key = `1/whatsapp_media/${fileId}.ogg`;
  await store.put(key, TONE_OGG, 'audio/ogg');
  const sha256 = createHash('sha256').update(TONE_OGG).digest('hex');
  await asMigrator(async (m) => {
    await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                               status, created_by)
            values (${fileId}, 1, 'whatsapp_media', ${store.bucket}, ${key}, ${`${fileId}.ogg`},
                    'audio/ogg', ${TONE_OGG.length}, ${sha256}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
    await m`update whatsapp_messages set file_id = ${fileId} where id = ${recorded.messageId}`;
  });
}

/** A video from a customer of company 1, recorded as the platform records one it does not keep. */
async function unkeptVideo(waId: string): Promise<void> {
  const workers = principalFor('system:workers', [1], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
  const recorded = await executeCommand(workers, { entityIds: [1] }, recordInboundWhatsApp, {
    phoneNumberId: WHATSAPP.numbers[1].phoneNumberId,
    waId,
    providerMessageId: `wamid.e2e.${newId()}`,
    kind: 'media',
    body: null,
    buttonPayload: null,
    sentAt: new Date().toISOString(),
    handledBy: 'people',
  });
  await executeCommand(workers, { entityIds: [1] }, noteWhatsAppVideo, {
    entityId: 1,
    messageId: recorded.messageId,
  });
}

/**
 * The customer with no lead and their chat, written once with fixed ids: straight to the tables,
 * since a delivery recorded as Meta's would have the lead intake make them a lead. They wrote
 * three days ago and had their answer within the hour, so the time to reply freely is over.
 */
async function customerWithoutLead(engineerId: string, executiveId: string): Promise<void> {
  const { accountId, name, message, answer } = WHATSAPP.withoutLead;
  const id = (n: number) => `${accountId.slice(0, -2)}${n.toString(16).padStart(2, '0')}`;
  const [threadId, inboundId, answerId] = [id(2), id(3), id(4)];
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${accountId}, 'farm', ${name}, ${engineerId}) on conflict (id) do nothing`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${accountId}, ${accountId}, 1, ${engineerId}, ${engineerId})
        on conflict (account_id, entity_id) do update set owner_id = excluded.owner_id`;
      const [made] = await tx<{ id: string }[]>`
        insert into whatsapp_threads (id, entity_id, channel_id, wa_id, account_id, handled_by,
                                      handoff_reason, handed_off_at, last_inbound_at,
                                      window_open_until, created_by)
        select ${threadId}, 1, c.id, '919800000154', ${accountId}, 'people', 'request',
               now() - interval '3 days', now() - interval '3 days', now() - interval '2 days',
               ${executiveId}
          from entity_channels c where c.entity_id = 1 and c.channel = 'whatsapp' and c.is_active
        on conflict (id) do nothing returning id`;
      if (made === undefined) return;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, provider_message_id, body_masked, created_at)
        values (${inboundId}, 1, ${threadId}, 'inbound', 'text', ${`wamid.e2e.${inboundId}`}, ${message},
                now() - interval '3 days')`;
      await tx`insert into whatsapp_messages (id, entity_id, thread_id, direction, kind, body_masked, status, sent_by, created_at)
        values (${answerId}, 1, ${threadId}, 'outbound', 'text', ${answer}, 'queued', ${executiveId},
                now() - interval '3 days' + interval '1 hour')`;
      for (const status of ['sent', 'delivered']) {
        await tx`update whatsapp_messages set status = ${status} where id = ${answerId}`;
      }
    }),
  );
}

/** The number WhatsApp names a customer's phone by: its E.164 digits without the plus. */
const waIdOf = (typed: string): string => `91${typed.replace(/\D/g, '')}`;

/**
 * WhatsApp for the journeys (messages.spec.ts, docs/03-roadmap-appendix/phase2.md §6.1): company
 * 1's and the snapshot company's numbers with their provider references, set as an Executive sets
 * them; an approved template of each; and, recorded as the platform records Meta's deliveries, a
 * new message from each project's customer in company 1 (so each run's reply window is open and the
 * chat waits for a reply) and the snapshot company's one chat, written once and kept open.
 */
export async function ensureWhatsAppJourneys(
  executiveId: string,
  engineerId: string,
): Promise<void> {
  const executive = principalFor('executive', [1, 2, 3, 4], { id: executiveId });
  for (const entityId of [1, SNAPSHOT_COMPANY.entityId] as const) {
    const number = WHATSAPP.numbers[entityId];
    await executeCommand(executive, { entityIds: [entityId] }, setEntityChannel, {
      entityId,
      channel: 'whatsapp',
      number: number.e164,
      providerRef: number.phoneNumberId,
      verified: true,
    });
    await executeCommand(executive, { entityIds: [entityId] }, registerWhatsAppTemplate, {
      entityId,
      name: WHATSAPP.template.name,
      label: 'Visit update',
      category: 'utility',
      params: [WHATSAPP.template.meaning],
    });
    const workers = principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID });
    await executeCommand(workers, { entityIds: [entityId] }, recordWhatsAppTemplateStatus, {
      name: WHATSAPP.template.name,
      language: 'en',
      status: 'approved',
    });
  }

  const inbound = (entityId: number, waId: string, body: string) =>
    executeCommand(
      principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
      { entityIds: [entityId] },
      recordInboundWhatsApp,
      {
        phoneNumberId: WHATSAPP.numbers[entityId as 1 | 3].phoneNumberId,
        waId,
        providerMessageId: `wamid.e2e.${newId()}`,
        kind: 'text',
        body,
        buttonPayload: null,
        sentAt: new Date().toISOString(),
        handledBy: 'people',
      },
    );
  for (const project of PROJECTS) {
    const customer = WHATSAPP.customers[project];
    await voiceNote(waIdOf(customer.phone));
    await unkeptVideo(waIdOf(customer.phone));
    await inbound(1, waIdOf(customer.phone), WHATSAPP.customerMessage);
  }

  const snapshotWaId = waIdOf(WHATSAPP.snapshot.customer.phone);
  const [found] = await asMigrator(
    (m) => m<{ id: string }[]>`select id from whatsapp_threads
                                where entity_id = ${SNAPSHOT_COMPANY.entityId} and wa_id = ${snapshotWaId}`,
  );
  if (found === undefined) {
    await inbound(SNAPSHOT_COMPANY.entityId, snapshotWaId, WHATSAPP.snapshot.message);
  }
  // W2: a photo of more than three years ago whose file the media retention job removed (its own
  // command), written once, so the chat shows the removed file's line.
  const [photo] = await asMigrator(
    (m) => m<{ id: string; removed: boolean }[]>`
      select msg.id, msg.media_summary is not null as removed from whatsapp_messages msg
        join whatsapp_threads t on t.id = msg.thread_id
       where t.entity_id = ${SNAPSHOT_COMPANY.entityId}
         and t.wa_id = ${snapshotWaId} and msg.kind = 'media'`,
  );
  if (photo === undefined) {
    await removedPhoto(SNAPSHOT_COMPANY.entityId, snapshotWaId);
  } else if (!photo.removed) {
    // A database made before the summary was kept: the job's command finishes the removal.
    const entityId = SNAPSHOT_COMPANY.entityId;
    await executeCommand(
      principalFor('system:workers', [entityId], { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
      { entityIds: [entityId] },
      expireWhatsAppMedia,
      { entityId, messageIds: [photo.id] },
    );
  }
  // The snapshot chat waits for its reply with its window open on every run, so its screenshot
  // shows the same reply box whatever day the database was made. Every journey chat is answered
  // by people, as one a person took over is (a new chat starts with the assistant).
  await asMigrator(
    (m) => m`update whatsapp_threads
                set window_open_until = now() + interval '1 day', needs_reply = true,
                    handled_by = 'people', handoff_reason = 'request',
                    handed_off_at = coalesce(handed_off_at, now())
              where entity_id = ${SNAPSHOT_COMPANY.entityId} and wa_id = ${snapshotWaId}`,
  );
  await asMigrator(
    (m) => m`update whatsapp_threads
                set handled_by = 'people', handoff_reason = 'request',
                    handed_off_at = coalesce(handed_off_at, now())
              where entity_id = 1 and wa_id = any (${PROJECTS.map((p) => waIdOf(WHATSAPP.customers[p].phone))})
                and handled_by = 'assistant'`,
  );
  await customerWithoutLead(engineerId, executiveId);
}
