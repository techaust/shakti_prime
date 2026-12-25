import { newId, type DeliveredEvent, type Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  testGstin,
  testPhone,
  testTag,
  whatsappChannel,
  whatsappCustomer,
  whatsappMediaMessage,
} from '@shakti/db/testing';
import {
  erasePrivacyRequest,
  executeCommand,
  listPrivacyItems,
  logPrivacyRequest,
  memoryFileStore,
  mergeCustomers,
  purgeErasedFiles,
  startPrivacyRequest,
  verhoeffCheckDigit,
  type FileStore,
} from '@shakti/domain';
import { sql } from 'drizzle-orm';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { systemWorkersPrincipal as workersOf } from '../src/workers/events/system-principal';
import { deleteErasedFiles, sweepErasedFiles } from '../src/workers/privacy/erased-files-event';
import { buildPrivacyExportJob } from '../src/workers/privacy/export-event';
import { sweepPrivacyExports } from '../src/workers/privacy/sweep-exports';

// DP1's export worker (docs/runs/phase7/dp1-privacy-rights.md, point 2) on real Postgres: the
// worker principal reads the person's records through the definer, writes them masked as the
// screens mask them into a ZIP, stores it under the file's own key and records it on the request
// with its counts; the Executive then opens it with privacy.read. A repeat builds nothing, and a
// request that asked for another file since builds nothing for the old one. The person's WhatsApp
// files go into the archive's own folder. The hourly sweep marks deleted only the copies whose
// bytes the store deleted, and an erasure's files lose their bytes.

afterAll(async () => {
  await closeDb();
  await closeOutboxDb();
});

const tag = testTag(8).toUpperCase();
const AADHAAR = `34567890123${verhoeffCheckDigit('34567890123')}`;
const PHONE = `+91${testPhone()}`;
const { gstin: GSTIN } = testGstin('08');
const account = newId();
const contact = newId();
const request = newId();
const fileId = newId();
let exec: Principal;
let workers: Principal;

function unzip(bytes: Uint8Array): Map<string, string> {
  const buf = Buffer.from(bytes);
  const files = new Map<string, string>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const packed = buf.readUInt32LE(at + 18);
    const nameLength = buf.readUInt16LE(at + 26);
    const extra = buf.readUInt16LE(at + 28);
    const name = buf.toString('utf8', at + 30, at + 30 + nameLength);
    const start = at + 30 + nameLength + extra;
    files.set(name, inflateRawSync(buf.subarray(start, start + packed)).toString('utf8'));
    at = start + packed;
  }
  return files;
}

function event(file: string, of = request): DeliveredEvent {
  return {
    id: newId(),
    sequence: '1',
    type: 'privacy.export.requested',
    entityId: 1,
    aggregateType: 'privacy_request',
    aggregateId: of,
    payload: { fileId: file, v: 1 },
  };
}

/** A file row of company 1 as the worker leaves it. */
async function fileRow(purpose: string, key: string): Promise<string> {
  const id = key.replace(/^.*\/([^/.]+)\..*$/, '$1');
  await asMigrator(
    (
      m,
    ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                               status, created_by)
      values (${id}, 1, ${purpose}, 'local', ${key}, 'file', 'application/octet-stream', 10,
              ${'e'.repeat(64)}, 'ready', ${workers.id})`,
  );
  return id;
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1]);
  workers = await createTestPrincipal('system:workers', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, gstin, created_by)
        values (${account}, 'farm', ${`Export farm ${tag}`}, ${GSTIN}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${account}, 1, ${exec.id})`;
      await tx`insert into contacts (id, name, email, created_by)
        values (${contact}, ${`Export person ${tag}`}, ${`export-${tag.toLowerCase()}@shakti.test`}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${contact}, 'owner', ${exec.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${contact}, ${PHONE}, true, ${exec.id})`;
      // A note written before the masking at input, holding an Aadhaar number and a phone.
      await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
        values (${newId()}, 1, ${account}, 'note', ${exec.id}, ${`Aadhaar ${AADHAAR}, mobile ${PHONE.slice(3)}`})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
        values (${request}, 1, 'access', 'contact', ${contact}, 'Asked for a copy',
                '2026-11-25', '2026-12-25', 'in_progress', ${exec.id}, now(), ${fileId}, ${exec.id})`;
    }),
  );
});

describe('the privacy export worker', () => {
  const store = memoryFileStore('local');
  const deps = () => ({ principal: workers, requestId: newId(), store, hosted: false });

  it('builds the masked export, stores it under its key and records it on the request', async () => {
    const outcome = await buildPrivacyExportJob(event(fileId), deps());
    expect(outcome).toMatchObject({ outcome: 'built', fileId, attached: true });
    const stored = store.objects.get(`1/privacy_export/${fileId}.zip`);
    expect(stored?.contentType).toBe('application/zip');
    const files = unzip(stored?.bytes ?? new Uint8Array());
    expect([...files.keys()]).toEqual([
      'Read me.txt',
      'People.csv',
      'Phone numbers.csv',
      'Customer records.csv',
      'Notes and history.csv',
    ]);
    const everything = [...files.values()].join('\n');
    expect(everything).not.toContain(AADHAAR);
    expect(everything).not.toContain(PHONE.slice(3));
    expect(everything).not.toContain(GSTIN);
    expect(files.get('Phone numbers.csv')).toContain(PHONE.slice(-4));
    expect(files.get('Read me.txt')).toContain('A copy of your records');

    const [row] = await asMigrator(
      (m) => m<{ export_file_id: string; export_counts: Record<string, number> }[]>`
        select export_file_id, export_counts from privacy_requests where id = ${request}`,
    );
    expect(row?.export_file_id).toBe(fileId);
    expect(row?.export_counts).toEqual({ people: 1, phones: 1, customers: 1, timeline: 1 });
    const opened = await asPrincipal(exec, async ({ tx }) => {
      const rows = (await tx.execute(
        sql`select name from files where id = ${fileId}`,
      )) as unknown as { name: string }[];
      return rows.map((r) => r.name);
    });
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatch(/^Records \d{2}-\d{2}-\d{4}\.zip$/);
  });

  it('records the archive it made, with its own counts, where an earlier try died with another stored', async () => {
    const again = newId();
    const person = newId();
    const asked = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by)
          values (${person}, ${`Export again ${tag}`}, ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          values (${newId()}, ${person}, ${`+91${testPhone()}`}, true, ${exec.id})`;
        await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                   received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
          values (${asked}, 1, 'access', 'contact', ${person}, 'Asked for a copy',
                  '2026-11-25', '2026-12-25', 'in_progress', ${exec.id}, now(), ${again}, ${exec.id})`;
      }),
    );
    const key = `1/privacy_export/${again}.zip`;
    // Its process ends once the bytes are in the store: nothing after that runs.
    const dead = () => Promise.reject(new Error('the process died'));
    const dying = { ...store, head: dead, get: dead, delete: dead };
    await expect(
      buildPrivacyExportJob(event(again, asked), { ...deps(), store: dying }),
    ).rejects.toThrow('the process died');
    expect(unzip(store.objects.get(key)?.bytes ?? new Uint8Array()).has('Phone numbers.csv')).toBe(
      true,
    );
    // A process that is gone marks nothing either.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select set_config('app.permissions', 'files.process:entity', true)`;
        await tx`update files set delete_refused_since = null where id = ${again}`;
      }),
    );
    // What the platform holds of them changes before the queue delivers it again.
    await asMigrator((m) => m`delete from contact_phones where contact_id = ${person}`);
    expect(await buildPrivacyExportJob(event(again, asked), deps())).toMatchObject({
      outcome: 'built',
      attached: true,
    });
    expect([...unzip(store.objects.get(key)?.bytes ?? new Uint8Array()).keys()]).toEqual([
      'Read me.txt',
      'People.csv',
    ]);
    const [recorded] = await asMigrator(
      (m) => m<{ export_counts: Record<string, number> }[]>`
        select export_counts from privacy_requests where id = ${asked}`,
    );
    expect(recorded?.export_counts).toEqual({ people: 1 });
  });

  it('builds nothing again for a file already recorded', async () => {
    expect(await buildPrivacyExportJob(event(fileId), deps())).toEqual({
      outcome: 'already',
      fileId,
    });
  });

  it('builds nothing for a file the request no longer wants', async () => {
    const older = newId();
    expect(await buildPrivacyExportJob(event(older), deps())).toEqual({
      outcome: 'not_wanted',
      fileId: older,
    });
    expect(store.objects.has(`1/privacy_export/${older}.zip`)).toBe(false);
  });
});

describe('the copy of a person who wrote on WhatsApp', () => {
  it('carries the files they sent in a folder of its own, never their keys', async () => {
    const store = memoryFileStore('memory');
    const channel = await whatsappChannel(1);
    const chat = await whatsappCustomer(1);
    const media = await whatsappMediaMessage(channel, chat, {
      at: new Date('2026-11-20T06:00:00Z'),
    });
    await store.put(media.key, new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg');
    const asked = newId();
    const file = newId();
    await asMigrator(
      (m) => m`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id, created_by)
        values (${asked}, 1, 'access', 'contact', ${chat.contactId}, 'Asked for a copy',
                '2026-11-25', '2026-12-25', 'in_progress', ${exec.id}, now(), ${file}, ${exec.id})`,
    );
    const outcome = await buildPrivacyExportJob(event(file, asked), {
      principal: workers,
      requestId: newId(),
      store,
      hosted: false,
    });
    expect(outcome).toMatchObject({ outcome: 'built', fileId: file });
    const files = unzip(
      store.objects.get(`1/privacy_export/${file}.zip`)?.bytes ?? new Uint8Array(),
    );
    expect([...files.keys()]).toContain('WhatsApp files/1-20112026.jpg');
    expect(files.get('WhatsApp files.csv')).toContain('WhatsApp files/1-20112026.jpg');
    expect([...files.values()].join('\n')).not.toContain(media.key);
  });
});

describe('the sweep of privacy exports', () => {
  it('marks deleted only the copies whose bytes the store deleted, and tries a refused one again', async () => {
    const store = memoryFileStore('local');
    const refusedId = newId();
    const goneId = newId();
    const refusedKey = `1/privacy_export/${refusedId}.zip`;
    const goneKey = `1/privacy_export/${goneId}.zip`;
    // Two copies no case names any more, so both are due.
    for (const key of [refusedKey, goneKey]) {
      await fileRow('privacy_export', key);
      await store.put(key, new Uint8Array([1]), 'application/zip');
    }
    const refusing: FileStore = {
      ...store,
      delete: (key) =>
        key === refusedKey ? Promise.reject(new Error('the store is down')) : store.delete(key),
    };
    const lines: { event: string }[] = [];
    const logger = { log: (_level: string, event: string) => void lines.push({ event }) };
    const first = await sweepPrivacyExports({ store: refusing, requestId: newId(), logger });
    expect(first.refused).toBeGreaterThanOrEqual(1);
    expect(lines.map((l) => l.event)).toContain('privacy.export_delete_failed');
    const state = async () =>
      Object.fromEntries(
        (
          await asMigrator(
            (m) => m<{ id: string; gone: boolean }[]>`
              select id, deleted_at is not null as gone from files where id in (${refusedId}, ${goneId})`,
          )
        ).map((r) => [r.id, r.gone]),
      );
    expect(await state()).toEqual({ [refusedId]: false, [goneId]: true });
    expect(store.objects.has(refusedKey)).toBe(true);
    expect(store.objects.has(goneKey)).toBe(false);

    // The next run, with the store back, removes the refused one.
    await sweepPrivacyExports({ store, requestId: newId(), logger });
    expect(await state()).toEqual({ [refusedId]: true, [goneId]: true });
    expect(store.objects.has(refusedKey)).toBe(false);
  });

  it('marks nothing where there is no store', async () => {
    const id = newId();
    await fileRow('privacy_export', `1/privacy_export/${id}.zip`);
    const swept = await sweepPrivacyExports({ store: undefined, requestId: newId() });
    expect(swept.expired).toBe(0);
    const [row] = await asMigrator(
      (m) =>
        m<{ gone: boolean }[]>`select deleted_at is not null as gone from files where id = ${id}`,
    );
    expect(row?.gone).toBe(false);
    await sweepPrivacyExports({ store: memoryFileStore('local'), requestId: newId() });
  });
});

describe('the files an erasure removed', () => {
  /** A person of company 1 who sent a WhatsApp file to company 1 and another to company 2. */
  async function personWithFilesInTwoCompanies(store: ReturnType<typeof memoryFileStore>) {
    const chat = await whatsappCustomer(1);
    await asMigrator(
      (m) => m`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${chat.accountId}, 2, ${exec.id})`,
    );
    const files = [];
    for (const entityId of [1, 2]) {
      const media = await whatsappMediaMessage(
        await whatsappChannel(entityId),
        { ...chat, entityId },
        { at: new Date(), bucket: store.bucket },
      );
      await store.put(media.key, new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg');
      files.push({ ...media, entityId });
    }
    return { chat, files };
  }

  /** The person's erasure, by the Executive of company 1, and the event it emitted. */
  async function erase(id: string, kind: 'contact' | 'lead' = 'contact'): Promise<DeliveredEvent> {
    const scope = { entityIds: [1], requestId: newId() };
    const made = await executeCommand(exec, scope, logPrivacyRequest, {
      entityId: 1,
      kind: 'erasure',
      subject: { kind, id },
      receivedOn: '2026-11-25',
      details: 'Asked by letter',
    });
    await executeCommand(exec, scope, startPrivacyRequest, { entityId: 1, requestId: made.id });
    const { version } = await asPrincipal(exec, (ctx) =>
      listPrivacyItems(ctx, { entityId: 1, requestId: made.id }),
    );
    await executeCommand(exec, scope, erasePrivacyRequest, {
      entityId: 1,
      requestId: made.id,
      confirm: true,
      seen: { version, choices: [] },
    });
    const [row] = await asOutboxPublisher(
      (m) => m<{ id: string; payload: DeliveredEvent['payload'] }[]>`
        select id, payload_json as payload from outbox_events
         where aggregate_id = ${made.id} and type = 'privacy.files.erased'`,
    );
    if (!row) throw new Error('no privacy.files.erased event');
    return {
      id: row.id,
      sequence: '1',
      type: 'privacy.files.erased',
      entityId: 1,
      aggregateType: 'privacy_request',
      aggregateId: made.id,
      payload: row.payload,
    };
  }

  const pending = async (ids: string[]) =>
    Object.fromEntries(
      (
        await asMigrator(
          (m) => m<{ id: string; pending: boolean; gone: boolean }[]>`
            select id, bytes_pending as pending, deleted_at is not null as gone
              from files where id in ${m(ids)}`,
        )
      ).map((r) => [r.id, { pending: r.pending, gone: r.gone }]),
    );

  it('lose their bytes in every company that holds one, each in its own company', async () => {
    const store = memoryFileStore('erased-files');
    const { chat, files } = await personWithFilesInTwoCompanies(store);
    const event = await erase(chat.contactId);
    expect(event.payload.files).toEqual(
      expect.arrayContaining(files.map((f) => ({ id: f.fileId, entityId: f.entityId }))),
    );
    const outcome = await deleteErasedFiles(event, { requestId: newId(), store });
    expect(outcome).toEqual({ deleted: 2, refused: 0, otherStore: 0 });
    for (const f of files) expect(store.objects.has(f.key)).toBe(false);
    expect(await pending(files.map((f) => f.fileId))).toEqual(
      Object.fromEntries(files.map((f) => [f.fileId, { pending: false, gone: true }])),
    );
    // Delivered again, it finds nothing more to delete.
    expect(await deleteErasedFiles(event, { requestId: newId(), store })).toEqual({
      deleted: 0,
      refused: 0,
      otherStore: 0,
    });
  });

  it('lose their bytes when they were uploaded for a merged customer and never filed', async () => {
    const store = memoryFileStore('erased-files');
    const asks = await whatsappCustomer(1);
    // The same person typed in twice, by name and number: an erasure by lead takes no one else.
    const merged = await whatsappCustomer(1, { e164: asks.e164 });
    const file = newId();
    const key = `1/customer_document/${file}.jpg`;
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, created_by, account_id)
        values (${file}, 1, 'customer_document', ${store.bucket}, ${key}, 'Light bill of the person.jpg',
                'image/jpeg', 3, ${'c'.repeat(64)}, 'ready', ${exec.id}, ${merged.accountId})`,
    );
    await store.put(key, new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg');
    await executeCommand(exec, { entityIds: [1], requestId: newId() }, mergeCustomers, {
      entityId: 1,
      keptAccountId: asks.accountId,
      mergedAccountId: merged.accountId,
    });
    // The customer kept has a claim, so it stays; the one merged into it has nothing the law keeps.
    const claim = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state,
                                            created_by)
        values (${claim}, 1, ${`PE/${claim}`}, ${asks.accountId}, 'No water flow', 'raised', ${exec.id})`,
    );
    const event = await erase(asks.opportunityId, 'lead');
    expect(event.payload.files).toEqual([{ id: file, entityId: 1 }]);
    expect(await deleteErasedFiles(event, { requestId: newId(), store })).toMatchObject({
      deleted: 1,
    });
    expect(store.objects.has(key)).toBe(false);
    expect(await pending([file])).toEqual({ [file]: { pending: false, gone: true } });
    const [row] = await asMigrator(
      (m) => m<{ name: string }[]>`select name from files where id = ${file}`,
    );
    expect(row?.name).toBe('Erased file');
  });

  it('keep a file the store refused due, and the hourly sweep removes it', async () => {
    const store = memoryFileStore('erased-files');
    const { chat, files } = await personWithFilesInTwoCompanies(store);
    const [first, second] = files;
    if (!first || !second) throw new Error('two files expected');
    const event = await erase(chat.contactId);
    const refusing: FileStore = {
      ...store,
      delete: (key) =>
        key === second.key ? Promise.reject(new Error('the store is down')) : store.delete(key),
    };
    const lines: string[] = [];
    const logger = { log: (_level: string, name: string) => void lines.push(name) };
    expect(await deleteErasedFiles(event, { requestId: newId(), store: refusing, logger })).toEqual(
      { deleted: 1, refused: 1, otherStore: 0 },
    );
    expect(lines).toContain('privacy.erased_file_delete_failed');
    expect(store.objects.has(second.key)).toBe(true);
    expect((await pending([second.fileId]))[second.fileId]).toEqual({ pending: true, gone: true });

    const swept = await sweepErasedFiles({ store, requestId: newId() });
    expect(swept.deleted).toBeGreaterThanOrEqual(1);
    expect(store.objects.has(second.key)).toBe(false);
    expect((await pending([second.fileId]))[second.fileId]).toEqual({ pending: false, gone: true });
  });

  it('are recorded removed only by the worker of the file’s own company', async () => {
    const store = memoryFileStore('erased-files');
    const { chat, files } = await personWithFilesInTwoCompanies(store);
    await erase(chat.contactId);
    const second = files[1];
    if (!second) throw new Error('two files expected');
    const purge = (entityIds: number[], principal: Principal) =>
      executeCommand(principal, { entityIds, requestId: newId() }, purgeErasedFiles, {
        fileIds: [second.fileId],
      });
    // The Executive may not; the worker of company 1 changes nothing of company 2's.
    await expect(purge([2], exec)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await purge([1], workersOf(1))).toEqual({ purged: 0 });
    expect(await purge([2], workersOf(2))).toEqual({ purged: 1 });
  });
});
