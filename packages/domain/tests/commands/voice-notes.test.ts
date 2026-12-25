import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  principalFor,
  whatsappChannel,
  whatsappCustomer,
  whatsappMediaMessage,
  whatsappMediaState,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import {
  deleteVoiceNote,
  noteWhatsAppVideo,
  playVoiceNote,
} from '../../src/commands/messaging/voice-notes';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { dueVoiceNotes } from '../../src/queries/calls/provider-calls';
import { readWhatsAppThread } from '../../src/queries/messaging/whatsapp';

// A customer's voice note, heard by whoever reads its chat, each listen audited, and removed when a
// call recording would be; and a video, not kept (docs/07-security.md §8), on real Postgres. The
// suites never clean these tables, so every assertion is about this run's own rows.

afterAll(closeDb);

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

const workers = (entityId = 1): Principal => ({
  ...principalFor('system:workers', [entityId]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
  kind: 'system',
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  );
}

async function failure(
  promise: Promise<unknown>,
): Promise<{ code: string | undefined; reason: unknown }> {
  try {
    await promise;
  } catch (e) {
    const error = e as { code?: string; details?: { reason?: unknown } };
    return { code: error.code, reason: error.details?.reason };
  }
  throw new Error('expected the command to fail');
}

const thread = (principal: Principal, threadId: string) =>
  asPrincipal(principal, (ctx) => readWhatsAppThread(ctx, { entityId: 1, threadId, limit: 50 }));

/** Whether a principal reads a chat, and whether the database lets it hear the chat's voice notes. */
async function reads(principal: Principal, threadId: string, bound?: string) {
  const [row] = await asPrincipalOn(
    principal,
    'app_user',
    async ({ tx }) =>
      (await tx.execute(sql`
        select exists (select 1 from whatsapp_threads where id = ${threadId}::uuid) as chat,
               app.whatsapp_listen_scope_ok(1::smallint, ${threadId}::uuid) as listen`)) as unknown as {
        chat: boolean;
        listen: boolean;
      }[],
    bound,
  );
  return row;
}

let channel: WhatsAppChannelFixture;
let customer: WhatsAppCustomerFixture;
let teamLead: Principal;
let otherTeamLead: Principal;
let otherCaller: Principal;
let manager: Principal;

const voiceNote = (at = daysAgo(1), status: 'ready' | 'scanning' = 'ready') =>
  whatsappMediaMessage(channel, customer, { at, contentType: 'audio/ogg', status });

beforeAll(async () => {
  channel = await whatsappChannel(1);
  customer = await whatsappCustomer(1);
  teamLead = await createTestPrincipal('sales_team_lead', [1], { teamId: customer.teamId });
  const otherTeamId = (await whatsappCustomer(1)).teamId;
  otherTeamLead = await createTestPrincipal('sales_team_lead', [1], { teamId: otherTeamId });
  otherCaller = await createTestPrincipal('tele_caller_cc', [1], { teamId: otherTeamId });
  manager = await createTestPrincipal('general_manager', [1]);
});

describe('messaging.voice_note.play', () => {
  it('is refused to every agent and to the workers, whatever chat they read', async () => {
    const note = await voiceNote();
    const input = { entityId: 1, messageId: note.messageId };
    const agents = ['agent:concierge', 'agent:chief', 'agent:copilot'] as const;
    for (const principal of [...agents.map((key) => principalFor(key, [1])), workers()]) {
      expect(await failure(run(principal, playVoiceNote, input))).toMatchObject({
        code: 'forbidden',
      });
    }
    // The database refuses an agent that reads the chat itself, in a run bound to it, not only the
    // command.
    const chief = principalFor('agent:chief', [1]);
    expect(await reads(chief, note.threadId, note.threadId)).toEqual({
      chat: true,
      listen: false,
    });
    expect(await reads(customer.owner, note.threadId)).toEqual({ chat: true, listen: true });
  });

  it('refuses a company outside the request, and finds nothing for a caller of another team', async () => {
    const note = await voiceNote();
    const input = { entityId: 1, messageId: note.messageId };
    expect(
      await failure(run(customer.owner, playVoiceNote, { ...input, entityId: 2 })),
    ).toMatchObject({ code: 'forbidden' });
    for (const principal of [otherCaller, otherTeamLead]) {
      expect(await failure(run(principal, playVoiceNote, input))).toEqual({
        code: 'not_found',
        reason: 'recording_missing',
      });
    }
  });

  it('answers where the note is kept to whoever reads the chat, each listen audited', async () => {
    const note = await voiceNote();
    const input = { entityId: 1, messageId: note.messageId };
    // The caller the customer wrote to, who holds no calls.recording.listen.
    expect(await run(customer.owner, playVoiceNote, input)).toEqual({
      messageId: note.messageId,
      fileId: note.fileId,
      bucket: note.bucket,
      key: note.key,
      name: expect.any(String) as string,
      contentType: 'audio/ogg',
    });
    await run(teamLead, playVoiceNote, input);
    const listens = await asMigrator(
      (m) => m<{ actor: string; after_json: unknown }[]>`
        select actor_principal_id as actor, after_json from audit_logs
         where command = 'messaging.voice_note.play' and aggregate_id = ${note.fileId}
         order by id`,
    );
    expect(listens).toHaveLength(2);
    expect(listens).toEqual(
      expect.arrayContaining(
        [customer.owner.id, teamLead.id].map((actor) => ({
          actor,
          after_json: { listenedAt: expect.any(String) as string },
        })),
      ),
    );
  });

  it('plays on a chat with no team, and on one matched to no customer, for whoever reads it', async () => {
    const alone = await whatsappCustomer(1);
    const note = await whatsappMediaMessage(channel, alone, {
      at: daysAgo(1),
      contentType: 'audio/ogg',
    });
    const input = { entityId: 1, messageId: note.messageId };
    await asMigrator(async (m) => {
      await m`update account_entities set team_id = null where account_id = ${alone.accountId}`;
      await m`update opportunities set team_id = null where id = ${alone.opportunityId}`;
    });
    expect(await run(alone.owner, playVoiceNote, input)).toMatchObject({ fileId: note.fileId });
    // Matched to no customer: read, and so heard, by who messages for the whole company.
    await asMigrator(
      (m) => m`update whatsapp_threads set account_id = null, opportunity_id = null,
                      contact_phone_id = null, assignee_id = null where id = ${note.threadId}`,
    );
    expect(await failure(run(alone.owner, playVoiceNote, input))).toMatchObject({
      code: 'not_found',
    });
    expect(await run(manager, playVoiceNote, input)).toMatchObject({ fileId: note.fileId });
  });

  it('plays no photo, and no note whose checks have not passed', async () => {
    const photo = await whatsappMediaMessage(channel, customer, { at: daysAgo(1) });
    const waiting = await voiceNote(daysAgo(1), 'scanning');
    for (const { messageId } of [photo, waiting]) {
      expect(await failure(run(teamLead, playVoiceNote, { entityId: 1, messageId }))).toEqual({
        code: 'not_found',
        reason: 'recording_missing',
      });
    }
  });

  it('tells the chat where each file’s checks stand', async () => {
    const note = await voiceNote();
    const waiting = await voiceNote(daysAgo(1), 'scanning');
    const refused = await whatsappMediaMessage(channel, customer, {
      at: daysAgo(1),
      status: 'rejected',
    });
    const read = await thread(customer.owner, note.threadId);
    const state = new Map(read.messages.map((m) => [m.id, [m.fileKind, m.fileState]]));
    expect(state.get(note.messageId)).toEqual(['sound', 'ready']);
    expect(state.get(waiting.messageId)).toEqual(['sound', 'checking']);
    expect(state.get(refused.messageId)).toEqual(['photo', 'refused']);
  });
});

describe('messaging.voice_note.delete', () => {
  /** Every voice note due of company 1, oldest first. */
  const due = (before = daysAgo(365)) =>
    asPrincipal(workers(), async (ctx) =>
      (await dueVoiceNotes(ctx, before, 500)).map((d) => d.fileId),
    );

  it('is refused to a person, and for a company outside the request', async () => {
    const note = await voiceNote(daysAgo(400));
    const input = { entityId: 1, fileId: note.fileId };
    for (const principal of [teamLead, customer.owner, workers(2)]) {
      expect(await failure(run(principal, deleteVoiceNote, input))).toMatchObject({
        code: 'forbidden',
      });
    }
    await expect(
      asPrincipal(teamLead, ({ tx }) =>
        tx.execute(sql`select * from app.voice_notes_due(now(), 5)`),
      ),
    ).rejects.toThrow();
    expect((await whatsappMediaState(note)).fileDeletedAt).toBeNull();
  });

  it('is due past twelve months only, and never for a photo', async () => {
    const old = await voiceNote(daysAgo(400));
    const recent = await voiceNote(daysAgo(330));
    const photo = await whatsappMediaMessage(channel, customer, { at: daysAgo(400) });
    const found = await due();
    expect(found).toContain(old.fileId);
    expect(found).not.toContain(recent.fileId);
    expect(found).not.toContain(photo.fileId);
  });

  it('is due at once when the customer was removed', async () => {
    const other = await whatsappCustomer(1);
    const note = await whatsappMediaMessage(channel, other, {
      at: daysAgo(2),
      contentType: 'audio/ogg',
    });
    expect(await due()).not.toContain(note.fileId);
    await asMigrator(
      (m) => m`update whatsapp_threads set wa_id = null where id = ${note.threadId}`,
    );
    expect(await due()).toContain(note.fileId);
  });

  it('marks the file deleted once, audited, and the message keeps what it was', async () => {
    const note = await voiceNote(daysAgo(400));
    const input = { entityId: 1, fileId: note.fileId };
    expect(await run(workers(), deleteVoiceNote, input)).toEqual({
      fileId: note.fileId,
      deleted: true,
    });
    expect(await run(workers(), deleteVoiceNote, input)).toEqual({
      fileId: note.fileId,
      deleted: false,
    });
    const state = await whatsappMediaState(note);
    expect(state.fileDeletedAt).not.toBeNull();
    expect(state.mediaSummary).toMatchObject({ contentType: 'audio/ogg', verdict: 'passed' });
    // It was not kept for the years a photo is, so the chat names no such period.
    expect(state.mediaSummary).not.toHaveProperty('keptYears');
    expect(await due()).not.toContain(note.fileId);
    expect(
      await failure(run(teamLead, playVoiceNote, { entityId: 1, messageId: note.messageId })),
    ).toMatchObject({ code: 'not_found' });
    const rows = await asMigrator(
      (m) => m<{ after_json: unknown }[]>`
        select after_json from audit_logs
         where command = 'messaging.voice_note.delete' and aggregate_id = ${note.fileId}`,
    );
    expect(rows).toEqual([{ after_json: { deletedAt: expect.any(String) as string } }]);
  });

  it('removes nothing but a voice note', async () => {
    const photo = await whatsappMediaMessage(channel, customer, { at: daysAgo(400) });
    expect(
      await run(workers(), deleteVoiceNote, { entityId: 1, fileId: photo.fileId }),
    ).toMatchObject({ deleted: false });
    expect((await whatsappMediaState(photo)).fileDeletedAt).toBeNull();
  });
});

describe('messaging.media.note_video', () => {
  /** A media message of the customer with no file, as one whose video was not fetched. */
  async function withoutFile(): Promise<{ threadId: string; messageId: string }> {
    const [row] = await asPrincipal(
      workers(),
      async ({ tx }) =>
        (await tx.execute(sql`
          select thread_id, message_id from app.whatsapp_record_inbound(
            ${channel.phoneNumberId}, ${customer.waId}, ${`wamid.${newId()}`}, 'media',
            null, null, now(), 'people')`)) as unknown as {
          thread_id: string;
          message_id: string;
        }[],
    );
    return { threadId: row?.thread_id ?? '', messageId: row?.message_id ?? '' };
  }

  it('is refused to a person, and for a company outside the request', async () => {
    const { messageId } = await withoutFile();
    for (const principal of [teamLead, customer.owner, workers(2)]) {
      expect(
        await failure(run(principal, noteWhatsAppVideo, { entityId: 1, messageId })),
      ).toMatchObject({ code: 'forbidden' });
    }
    // Company 2's workers, asking in their own company, change nothing in company 1.
    expect(await run(workers(2), noteWhatsAppVideo, { entityId: 2, messageId })).toMatchObject({
      noted: false,
    });
  });

  it('notes once that a video came and was not kept, which the chat shows', async () => {
    const { threadId, messageId } = await withoutFile();
    const input = { entityId: 1, messageId };
    expect(await run(workers(), noteWhatsAppVideo, input)).toEqual({ messageId, noted: true });
    expect(await run(workers(), noteWhatsAppVideo, input)).toEqual({ messageId, noted: false });
    const { messages } = await thread(customer.owner, threadId);
    expect(messages.find((m) => m.id === messageId)).toMatchObject({
      kind: 'media',
      fileId: null,
      fileState: null,
      mediaSummary: { contentType: 'video/mp4', verdict: 'not_kept' },
    });
  });

  it('changes nothing on a message that has its file', async () => {
    const photo = await whatsappMediaMessage(channel, customer, { at: daysAgo(1) });
    expect(
      await run(workers(), noteWhatsAppVideo, { entityId: 1, messageId: photo.messageId }),
    ).toMatchObject({ noted: false });
    expect((await whatsappMediaState(photo)).mediaSummary).toBeNull();
  });
});
