import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  closeDb,
  createTestPrincipal,
  whatsappChannel,
  whatsappCustomer,
  whatsappMediaMessage,
  whatsappMediaState,
  type WhatsAppChannelFixture,
  type WhatsAppCustomerFixture,
  type WhatsAppMediaFixture,
} from '@shakti/db/testing';
import { memoryFileStore } from '@shakti/domain';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { answerTo, fromPageOf } from './support/from-page';

// A customer's voice note (docs/07-security.md §8), heard by whoever reads its chat: opened only
// through its own audited action, never as any file is, and removed by the calls' hourly sweep. The
// request, the signed-in caller and the store are stand-ins; the commands and database are real.

const request = vi.hoisted((): { principal: Principal | undefined; store: unknown } => ({
  principal: undefined,
  store: undefined,
}));

vi.mock('next/headers', () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve({ get: () => undefined, set: () => undefined }),
}));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
  currentPrincipalQuietly: () => Promise.resolve(request.principal),
}));
vi.mock('../src/files/store', () => ({ fileStore: () => request.store }));

const { openFile } = await import('../src/actions/files');
const { openVoiceNote } = await import('../src/actions/messaging');
const { sweepCalls } = await import('../src/workers/calls/sweep-calls');

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

let channel: WhatsAppChannelFixture;
let customer: WhatsAppCustomerFixture;
let teamLead: Principal;
let otherCaller: Principal;

beforeAll(async () => {
  channel = await whatsappChannel(1);
  customer = await whatsappCustomer(1);
  teamLead = await createTestPrincipal('sales_team_lead', [1], { teamId: customer.teamId });
  otherCaller = (await whatsappCustomer(1)).owner;
});
afterAll(closeDb);

async function voiceNote(
  store: ReturnType<typeof memoryFileStore>,
  days: number,
  checkedCopy = false,
) {
  const note = await whatsappMediaMessage(channel, customer, {
    at: daysAgo(days),
    contentType: 'audio/ogg',
    bucket: store.bucket,
    checkedCopy,
  });
  await store.put(note.key, Uint8Array.from([1, 2, 3]), 'audio/ogg');
  return note;
}

const listens = async (note: WhatsAppMediaFixture): Promise<number> => {
  const [row] = await asMigrator(
    (m) => m<{ n: number }[]>`
      select count(*)::int as n from audit_logs
       where command = 'messaging.voice_note.play' and aggregate_id = ${note.fileId}`,
  );
  return row?.n ?? 0;
};

describe('a customer’s voice note', () => {
  it('plays for whoever reads the chat through its own action, each opening audited, and for no one else', async () => {
    const store = memoryFileStore();
    request.store = store;
    const note = await voiceNote(store, 1);
    const input = { entityId: 1, messageId: note.messageId };

    request.principal = customer.owner;
    const opened = await openVoiceNote(input, undefined, fromPageOf(request.principal));
    expect(opened).toEqual(
      answerTo(request.principal, { ok: true, data: { url: expect.any(String) as string } }),
    );
    expect(await openVoiceNote(input, true, fromPageOf(request.principal))).toMatchObject({
      ok: true,
    });
    expect(await listens(note)).toBe(2);

    request.principal = otherCaller;
    expect((await openVoiceNote(input, undefined, fromPageOf(request.principal))).ok).toBe(false);
    expect(await listens(note)).toBe(2);
  });

  it('plays for a team lead of two companies, in the chat’s own', async () => {
    const store = memoryFileStore();
    request.store = store;
    const note = await voiceNote(store, 1);
    // Under All companies the request carries no team, so the note is asked for as its chat is.
    request.principal = await createTestPrincipal('sales_team_lead', [1, 2], {
      entityTeams: [{ entityId: 1, teamId: customer.teamId }],
    });
    expect(
      await openVoiceNote(
        { entityId: 1, messageId: note.messageId },
        undefined,
        fromPageOf(request.principal),
      ),
    ).toMatchObject({
      ok: true,
    });
    expect(
      await openVoiceNote(
        { entityId: 2, messageId: note.messageId },
        undefined,
        fromPageOf(request.principal),
      ),
    ).toMatchObject({
      ok: false,
      error: 'recording_missing',
    });
    expect(await listens(note)).toBe(1);
  });

  it('is never opened as a file, which would leave no trace of the listen', async () => {
    const store = memoryFileStore();
    request.store = store;
    const note = await voiceNote(store, 1);
    const photo = await whatsappMediaMessage(channel, customer, {
      at: daysAgo(1),
      bucket: store.bucket,
    });
    for (const principal of [teamLead, customer.owner]) {
      request.principal = principal;
      expect(await openFile(note.fileId)).toEqual(
        answerTo(request.principal, { ok: false, error: 'file_missing' }),
      );
      expect(await openFile(photo.fileId)).toMatchObject({ ok: true });
    }
  });

  it('is removed by the calls’ hourly sweep past twelve months, and not before', async () => {
    const store = memoryFileStore();
    const old = await voiceNote(store, 400, true);
    // The upload its checked copy replaced, left behind by a deletion that failed.
    const original = old.originalKey ?? '';
    await store.put(original, Uint8Array.from([1]), 'audio/ogg');
    const recent = await voiceNote(store, 330);
    const swept = await sweepCalls({ store, requestId: newId() });
    expect(swept.voiceNotesRemoved).toBeGreaterThanOrEqual(1);
    expect(store.objects.has(old.key)).toBe(false);
    expect(store.objects.has(original)).toBe(false);
    expect(store.objects.has(recent.key)).toBe(true);
    expect((await whatsappMediaState(old)).fileDeletedAt).not.toBeNull();
    expect((await whatsappMediaState(recent)).fileDeletedAt).toBeNull();
  });
});
