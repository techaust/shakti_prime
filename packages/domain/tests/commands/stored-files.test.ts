import {
  newId,
  type NoticeBatchDto,
  type Principal,
  type ReserveFileInput,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestUser,
  PIPELINE_SEED,
  principalFor,
  stageId,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { attachCallRecording, callRecordingKey } from '../../src/commands/calls/provider-calls';
import { recordRenderedFile } from '../../src/commands/files/record-rendered';
import {
  dropFileBytes,
  recordRefusedFiles,
  reserveFile,
} from '../../src/commands/files/stored-bytes';
import {
  checkStoredRound,
  deleteUnheldFile,
  recordStoredRound,
  releaseStoredRound,
} from '../../src/commands/files/stored-round';
import { sweepUploads } from '../../src/commands/files/sweep-uploads';
import { attachWhatsAppMedia, recordInboundWhatsApp } from '../../src/commands/messaging/platform';
import { scanNotices } from '../../src/commands/notifications/notify';
import { erasePrivacyRequest } from '../../src/commands/privacy/requests';
import { uploadKey } from '../../src/files/limits';
import { storeBeside, StoredBytesMissing, storeRowFirst } from '../../src/files/row-first';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { memoryFileStore, sha256Hex, type FileStore } from '../../src/ports/file-store';
import {
  quoteErasureMark,
  refusedFiles,
  refusedLeftOvers,
} from '../../src/queries/files/file-queries';
import { choose, eraseNow, erasureExecutive, inHand, itemsOf, seenNow } from './erasure-support';

/*
 * No file without its row, and no row without its file (docs/04-architecture.md §9), on real
 * Postgres and a store of each test's own: what each step leaves when the process dies there and
 * what finds it, an erasure that comes between two steps, and what a refused deletion records.
 */

type Migrator = Parameters<Parameters<typeof asMigrator>[0]>[0];

const E = 1;
const tag = testTag(8).toUpperCase();
const priceList = newId();
const PDF = new TextEncoder().encode('%PDF-1.4 a paper');
const OTHER = new TextEncoder().encode('%PDF-1.4 a paper, printed again');
let exec: Principal;
/** The Executive the erasures of `erasure-support.ts` run as. */
let eraser: Principal;
let worker: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  eraser = await erasureExecutive();
  worker = await createTestPrincipal('system:workers', [E]);
  await asMigrator(
    (m) => m`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
      values (${priceList}, ${tierId('dealer')}, ${E},
              ${1_200_000 + (Number.parseInt(priceList.slice(-6), 16) % 800_000)}, '2090-01-01', now())`,
  );
});
afterAll(closeDb);

/** A command as the app runs it: a transaction of its own, committed. */
const run = <T>(
  principal: Principal,
  command: AnyCommand,
  input: unknown,
  store?: FileStore,
): Promise<T> =>
  executeCommand(
    principal,
    { entityIds: [...principal.entityIds] },
    command,
    input,
    store === undefined ? {} : { fileStore: store },
  ) as Promise<T>;

async function row(id: string) {
  const [found] = await asMigrator(
    (m) => m<
      {
        status: string;
        reason: string | null;
        deleted: boolean;
        due: boolean;
        marked: boolean;
        size: number;
      }[]
    >`select status, scan_result ->> 'rejectReason' as reason, deleted_at is not null as deleted,
             bytes_pending as due, delete_refused_since is not null as marked, size
        from files where id = ${id}`,
  );
  return found;
}

/** A file of the platform's own to reserve, in the store's bucket. */
function recordingOf(store: FileStore, fileId = newId()): ReserveFileInput {
  return {
    entityId: E,
    fileId,
    purpose: 'call_recording',
    bucket: store.bucket,
    key: callRecordingKey(E, fileId, 'audio/mpeg'),
    name: 'call-recording.mp3',
    contentType: 'audio/mpeg',
    size: PDF.length,
    sha256: sha256Hex(PDF),
  };
}

const paperOf = (store: FileStore, fileId: string, bytes: Uint8Array = PDF) => ({
  entityId: E,
  fileId,
  purpose: 'challan_pdf',
  bucket: store.bucket,
  key: uploadKey(E, 'challan_pdf', fileId, 'application/pdf'),
  name: 'Challan.pdf',
  size: bytes.length,
  sha256: sha256Hex(bytes),
});

/** As the owner of the tables, holding the worker's grant, which the files' guard asks for. */
const asOwner = (work: (tx: Parameters<Parameters<Migrator['begin']>[1]>[0]) => Promise<unknown>) =>
  asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`select set_config('app.permissions', 'files.process:entity', true)`;
      await work(tx);
    }),
  );

const ageBy = (id: string, hours: number) =>
  asOwner(
    (tx) => tx`update files
                set created_at = created_at - make_interval(hours => ${hours}),
                    scan_result = case when scan_result ? 'reservedAt'
                      then jsonb_set(scan_result, '{reservedAt}',
                             to_jsonb((scan_result ->> 'reservedAt')::timestamptz - make_interval(hours => ${hours})))
                      else scan_result end
              where id = ${id}`,
  );

/** What the hourly files sweep does with uploads never finished. */
async function sweep(store: FileStore): Promise<void> {
  const swept = await run<{ fileIds: string[] }>(worker, sweepUploads, { olderThanMinutes: 1440 });
  const due = await executeQuery(worker, { entityIds: [E] }, (ctx) =>
    refusedLeftOvers(ctx, E, store.bucket, 100),
  );
  for (const fileId of new Set([...swept.fileIds, ...due])) {
    await run(worker, dropFileBytes, { entityId: E, fileId }, store).catch(() => undefined);
  }
}

const bucketOf = () => `stored-${testTag(10).toLowerCase()}`;

/** A photo recorded as sent on WhatsApp, with the row of the file that is still to be stored. */
async function sentPhoto(store: FileStore) {
  const chat = await whatsappCustomer(E);
  const channel = await whatsappChannel(E);
  const sent = await run<{ messageId: string }>(worker, recordInboundWhatsApp, {
    phoneNumberId: channel.phoneNumberId,
    waId: chat.waId,
    providerMessageId: `wamid.${newId()}`,
    kind: 'media',
    body: null,
    buttonPayload: null,
    handledBy: 'people',
    sentAt: new Date().toISOString(),
  });
  const fileId = newId();
  const file = {
    entityId: E,
    fileId,
    bucket: store.bucket,
    key: uploadKey(E, 'whatsapp_media', fileId, 'image/jpeg'),
    contentType: 'image/jpeg',
    size: PDF.length,
    sha256: sha256Hex(PDF),
  };
  await run(worker, reserveFile, { ...file, purpose: 'whatsapp_media', name: 'photo.jpg' });
  return { chat, messageId: sent.messageId, file };
}

interface Customer {
  account: string;
  person: string;
  phone: string;
  lead: string;
}
async function customer(): Promise<Customer> {
  const c = { account: newId(), person: newId(), phone: newId(), lead: newId() };
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${c.account}, 'farm', ${`Certain farm ${tag}`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${c.account}, ${E}, ${exec.id})`;
      await tx`insert into contacts (id, name, created_by)
        values (${c.person}, ${`Certain person ${tag}`}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${c.account}, ${c.person}, 'owner', ${exec.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, created_by)
        values (${c.phone}, ${c.person}, ${`+91${testPhone()}`}, ${exec.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
        values (${c.lead}, ${E}, ${c.account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${exec.id})`;
    }),
  );
  return c;
}

async function quoteOf(c: Customer): Promise<string> {
  const quote = newId();
  await asMigrator(
    (m) => m`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
               price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state, subtotal,
               cgst, sgst, igst, tax_total, round_off, grand_total, created_by)
      values (${quote}, ${E}, ${`SF${tag}/Q/${quote.slice(-6)}`}, '2098-99', ${c.lead}, ${c.account},
              ${tierId('dealer')}, ${priceList}, 'none', '08', 'intra', now() + interval '15 days',
              'draft', 1000, 90, 90, 0, 180, 0, 1180, ${exec.id})`,
  );
  return quote;
}
async function callOf(c: Customer): Promise<string> {
  const call = newId();
  await asMigrator(
    (m) => m`insert into provider_calls (id, entity_id, opportunity_id, contact_phone_id, caller_id,
               direction, series, purpose, status, started_at, ended_at, duration_s)
      values (${call}, ${E}, ${c.lead}, ${c.phone}, ${exec.id}, 'outbound', '160', 'service',
              'completed', now() - interval '5 minutes', now() - interval '1 minute', 240)`,
  );
  return call;
}
const attach = (store: FileStore, call: string) => {
  const file = recordingOf(store, call);
  return run<{ outcome: string }>(
    worker,
    attachCallRecording,
    {
      entityId: E,
      providerCallId: call,
      fileId: call,
      bucket: file.bucket,
      key: file.key,
      contentType: 'audio/mpeg',
      size: file.size,
      sha256: file.sha256,
    },
    store,
  );
};

describe('files.file.reserve', () => {
  it('writes the row before any byte, once, for the worker alone and in its own company', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    for (const principal of [exec, principalFor('agent:copilot', [E])]) {
      await expect(run(principal, reserveFile, file)).rejects.toMatchObject({ code: 'forbidden' });
    }
    const elsewhere = await createTestPrincipal('system:workers', [2]);
    await expect(run(elsewhere, reserveFile, file)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await run(worker, reserveFile, file)).toEqual({
      fileId: file.fileId,
      reservation: 'reserved',
    });
    expect(await row(file.fileId)).toMatchObject({ status: 'pending', marked: false });
    // Again, as a delivery that ran again: the same row, waiting.
    expect(await run(worker, reserveFile, file)).toMatchObject({ reservation: 'reserved' });
    const audited = await asMigrator(
      (m) => m<{ n: number }[]>`select count(*)::int as n from audit_logs
        where command = 'files.file.reserve' and aggregate_id = ${file.fileId}`,
    );
    expect(audited[0]?.n).toBe(1);
  });

  it('refuses a key, a type or a file of another', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    for (const wrong of [
      { key: `${String(E)}/call_recording/${newId()}.mp3` },
      { key: `2/call_recording/${file.fileId}.mp3` },
      { contentType: 'image/png', key: file.key.replace('.mp3', '.png') },
      { purpose: 'privacy_export' },
    ]) {
      await expect(run(worker, reserveFile, { ...file, ...wrong })).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
    await run(worker, reserveFile, file);
    await expect(
      run(worker, reserveFile, { ...file, bucket: `${store.bucket}-2` }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });

  it('says so when the file was deleted meanwhile, and takes up one the sweep refused', async () => {
    const store = memoryFileStore(bucketOf());
    const erased = recordingOf(store);
    await run(worker, reserveFile, erased);
    await asMigrator((m) => m`update files set deleted_at = now() where id = ${erased.fileId}`);
    expect(await run(worker, reserveFile, erased)).toMatchObject({ reservation: 'refused' });

    const late = recordingOf(store);
    await run(worker, reserveFile, late);
    await ageBy(late.fileId, 25);
    await sweep(store);
    expect(await row(late.fileId)).toMatchObject({
      status: 'rejected',
      reason: 'file_upload_abandoned',
      marked: false,
    });
    expect(await run(worker, reserveFile, late)).toMatchObject({ reservation: 'reserved' });
    // Its day runs from now, though it was begun more than a day ago.
    await sweep(store);
    expect(await row(late.fileId)).toMatchObject({ status: 'pending', reason: null });
    await ageBy(late.fileId, 25);
    await sweep(store);
    expect(await row(late.fileId)).toMatchObject({ status: 'rejected' });
  });
});

describe('a file is recorded ready', () => {
  it('only with exactly its bytes in the store, by every command that records one', async () => {
    const store = memoryFileStore(bucketOf());
    const id = newId();
    const paper = paperOf(store, id);
    await run(worker, recordRenderedFile, { ...paper, awaitingBytes: true }, store);
    await expect(run(worker, recordRenderedFile, paper, store)).rejects.toBeInstanceOf(
      StoredBytesMissing,
    );
    await store.put(paper.key, OTHER, 'application/pdf');
    await expect(run(worker, recordRenderedFile, paper, store)).rejects.toBeInstanceOf(
      StoredBytesMissing,
    );
    // Nor with others of the very same size.
    const [first, twin] = [newId(), PDF.map((byte, i) => (i === PDF.length - 1 ? byte + 1 : byte))];
    const same = paperOf(store, first);
    await run(worker, recordRenderedFile, { ...same, awaitingBytes: true }, store);
    await store.put(same.key, twin, 'application/pdf');
    await expect(run(worker, recordRenderedFile, same, store)).rejects.toBeInstanceOf(
      StoredBytesMissing,
    );
    expect(await row(id)).toMatchObject({ status: 'pending' });
    expect(await run(worker, recordRenderedFile, paperOf(store, id, OTHER), store)).toMatchObject({
      status: 'ready',
    });
    // Nor without a store to ask, or with another than the one named.
    await expect(run(worker, recordRenderedFile, paperOf(store, newId()))).rejects.toMatchObject({
      code: 'internal',
    });
    await expect(
      run(worker, recordRenderedFile, paperOf(store, newId()), memoryFileStore('elsewhere')),
    ).rejects.toMatchObject({ code: 'internal' });
  });
});

describe('files.file.drop_bytes', () => {
  it('deletes what a waiting or refused row does not hold, and nothing a ready one does', async () => {
    const store = memoryFileStore(bucketOf());
    const waiting = recordingOf(store);
    await run(worker, reserveFile, waiting);
    await store.put(waiting.key, PDF, 'audio/mpeg');
    expect(
      await run(worker, dropFileBytes, { entityId: E, fileId: waiting.fileId }, store),
    ).toMatchObject({ dropped: true });
    expect(store.objects.size).toBe(0);
    expect(await row(waiting.fileId)).toMatchObject({ status: 'pending' });

    // For good: the id is never used again.
    await store.put(waiting.key, PDF, 'audio/mpeg');
    await run(worker, dropFileBytes, { entityId: E, fileId: waiting.fileId, forGood: true }, store);
    expect(store.objects.size).toBe(0);
    expect(await row(waiting.fileId)).toMatchObject({ status: 'rejected' });

    const kept = paperOf(store, newId());
    await run(worker, recordRenderedFile, { ...kept, awaitingBytes: true }, store);
    await store.put(kept.key, PDF, 'application/pdf');
    await run(worker, recordRenderedFile, kept, store);
    for (const forGood of [false, true]) {
      expect(
        await run(worker, dropFileBytes, { entityId: E, fileId: kept.fileId, forGood }, store),
      ).toMatchObject({ dropped: false });
    }
    expect(await store.get(kept.key)).toBeDefined();
    expect(await row(kept.fileId)).toMatchObject({ status: 'ready' });
  });

  it('leaves alone what has a sweep of its own: a replaced file, and a photo no record used', async () => {
    const store = memoryFileStore(bucketOf());
    for (const reason of ['file_replaced', 'file_unused']) {
      const file = recordingOf(store);
      await run(worker, reserveFile, file);
      await store.put(file.key, PDF, 'audio/mpeg');
      await asOwner(
        (
          tx,
        ) => tx`update files set status = 'rejected', delete_refused_since = now() - interval '1 day',
                      scan_result = ${JSON.stringify({ rejectReason: reason })}::text::jsonb
                    where id = ${file.fileId}`,
      );
      await sweep(store);
      const { entityId, fileId } = file;
      expect(await run(worker, dropFileBytes, { entityId, fileId }, store), reason).toEqual({
        fileId,
        dropped: false,
      });
      expect(store.objects.has(file.key), reason).toBe(true);
    }
  });

  it('is the worker’s, of the file’s company and the store that holds it', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await run(worker, reserveFile, file);
    await store.put(file.key, PDF, 'audio/mpeg');
    const input = { entityId: E, fileId: file.fileId };
    await expect(run(exec, dropFileBytes, input, store)).rejects.toMatchObject({
      code: 'forbidden',
    });
    const elsewhere = await createTestPrincipal('system:workers', [2]);
    await expect(run(elsewhere, dropFileBytes, input, store)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await run(elsewhere, dropFileBytes, { ...input, entityId: 2 }, store)).toMatchObject({
      dropped: false,
    });
    const other: FileStore = { ...store, bucket: `${store.bucket}-2` };
    expect(await run(worker, dropFileBytes, input, other)).toMatchObject({ dropped: false });
    expect(await store.get(file.key)).toBeDefined();
  });
});

describe('a process that dies on the way (storeRowFirst)', () => {
  const dead = () => Promise.reject(new Error('the process died'));

  /** Stores a file on a store where everything after a step fails, as if nothing ran any more. */
  async function until(step: 'reserve' | 'put', store: FileStore, file: ReserveFileInput) {
    const gone: FileStore = {
      ...store,
      put:
        step === 'reserve'
          ? dead
          : async (...args) => {
              await store.put(...args);
              throw new Error('the process died');
            },
      delete: dead,
    };
    await expect(
      storeRowFirst({
        store: gone,
        key: file.key,
        bytes: PDF,
        contentType: file.contentType,
        reserve: async () =>
          (await run<{ reservation: 'reserved' }>(worker, reserveFile, file)).reservation,
        record: () => dead(),
        drop: () => dead(),
      }),
    ).rejects.toThrow('the process died');
  }

  it('after the row: nothing stored, and the sweep closes the row a day later', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await until('reserve', store, file);
    expect(store.objects.size).toBe(0);
    expect(await row(file.fileId)).toMatchObject({ status: 'pending' });
    await ageBy(file.fileId, 25);
    await sweep(store);
    expect(await row(file.fileId)).toMatchObject({ status: 'rejected', marked: false });
  });

  it('after the bytes: they have their row, and the sweep takes both a day later', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await until('put', store, file);
    expect(store.objects.size).toBe(1);
    expect(await row(file.fileId)).toMatchObject({ status: 'pending' });
    await sweep(store);
    expect(store.objects.size).toBe(1);
    await ageBy(file.fileId, 25);
    await sweep(store);
    expect(store.objects.size).toBe(0);
    expect(await row(file.fileId)).toMatchObject({ status: 'rejected', marked: false });
  });

  it('after the sweep refused the row and before it deleted the bytes: the next hour does', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await until('put', store, file);
    await ageBy(file.fileId, 25);
    // The sweep's process dies between its two steps.
    await run(worker, sweepUploads, { olderThanMinutes: 1440 });
    expect(await row(file.fileId)).toMatchObject({ status: 'rejected', marked: true });
    expect(store.objects.size).toBe(1);
    await sweep(store);
    expect(store.objects.size).toBe(0);
    expect(await row(file.fileId)).toMatchObject({ marked: false });
  });

  it('after the bytes: the next try records its own bytes, not the ones that lie there', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await until('put', store, file);
    const again = (drop?: () => Promise<unknown>) =>
      storeRowFirst({
        store,
        key: file.key,
        bytes: OTHER,
        contentType: file.contentType,
        reserve: async () =>
          (await run<{ reservation: 'reserved' }>(worker, reserveFile, file)).reservation,
        record: (stored) => Promise.resolve(sha256Hex(stored)),
        ...(drop === undefined ? {} : { drop }),
      });
    // Where the caller may not delete, it records what lies there as what it is.
    expect(await again()).toMatchObject({ outcome: 'stored', recorded: sha256Hex(PDF) });
    // A store that refuses the deletion leaves nothing recorded, for the next delivery.
    await expect(again(dead)).rejects.toThrow('the process died');
    const { entityId, fileId } = file;
    expect(
      await again(() => run(worker, dropFileBytes, { entityId, fileId }, store)),
    ).toMatchObject({ outcome: 'stored', recorded: sha256Hex(OTHER) });
    expect(sha256Hex(store.objects.get(file.key)?.bytes ?? PDF)).toBe(sha256Hex(OTHER));
  });

  it('and nothing but the keys a file’s row names is stored beside an upload', async () => {
    const store = memoryFileStore(bucketOf());
    const upload = { key: `1/knowledge/${newId()}.pdf`, contentType: 'application/pdf' };
    const stem = upload.key.replace('.pdf', '');
    for (const key of [`${stem}-checked.pdf`, `${stem}-checked/p0001.jpg`]) {
      await storeBeside(store, upload, key, PDF, 'application/pdf');
    }
    for (const key of [`${stem}-copy.pdf`, `1/knowledge/${newId()}.pdf`]) {
      await expect(storeBeside(store, upload, key, PDF, 'application/pdf')).rejects.toMatchObject({
        code: 'internal',
      });
    }
    expect(store.objects.size).toBe(2);
  });
});

describe('an erasure that comes between two steps wins', () => {
  interface Subject {
    kind: string;
    id: string;
  }
  /** The request in hand, with everything it asks about chosen to go. */
  async function asked(subject: Subject): Promise<string> {
    const requestId = await inHand('erasure', subject);
    for (const item of await itemsOf(requestId)) await choose(requestId, item, 'erase');
    return requestId;
  }
  const erase = async (subject: Subject) => eraseNow(await asked(subject));

  /** An erasure that has done its work and not yet committed, until `end`. */
  async function erasing(subject: Subject) {
    const requestId = await asked(subject);
    const seen = await seenNow(requestId);
    let end: () => void = () => undefined;
    const ended = new Promise<void>((done) => {
      end = done;
    });
    let worked: () => void = () => undefined;
    const done = new Promise<void>((resolve) => {
      worked = resolve;
    });
    const committed = asPrincipal(eraser, async (context) => {
      await runCommand(
        erasePrivacyRequest,
        { context, audit, outbox },
        { entityId: E, requestId, confirm: true, seen },
      );
      worked();
      await ended;
    });
    await Promise.race([done, committed]);
    return { end, committed };
  }

  /** One more person of the customer's, so an erasure of one leaves the customer to the others. */
  async function another(c: Customer): Promise<string> {
    const id = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by)
          values (${id}, ${`Another ${testTag(10)}`}, ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, created_by)
          values (${newId()}, ${id}, ${`+91${testPhone()}`}, ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${c.account}, ${id}, 'family', ${exec.id})`;
      }),
    );
    return id;
  }

  const pdfOf = async (quote: string) => {
    const [found] = await asMigrator(
      (m) => m<{ file: string | null }[]>`
        select pdf_file_id as file from quotes where id = ${quote}`,
    );
    return found?.file;
  };

  /** A quote's print as the render worker makes it, with what happens before it is recorded. */
  async function printed(
    store: FileStore,
    quote: string,
    between: () => Promise<void>,
    { fileId = newId(), bytes = PDF, diesAt = 'never' as 'never' | 'reserved' | 'stored' } = {},
  ) {
    const dead = () => Promise.reject(new Error('the process died'));
    const seen = await executeQuery(worker, { entityIds: [E] }, (ctx) =>
      quoteErasureMark(ctx, E, quote),
    );
    const file = {
      ...paperOf(store, fileId, bytes),
      purpose: 'quote_pdf',
      key: uploadKey(E, 'quote_pdf', fileId, 'application/pdf'),
      quoteId: quote,
      erasureSeen: seen,
    };
    const outcome = await storeRowFirst({
      store: diesAt === 'reserved' ? { ...store, put: dead } : store,
      key: file.key,
      bytes,
      contentType: 'application/pdf',
      reserve: async () => {
        await run(worker, recordRenderedFile, { ...file, awaitingBytes: true }, store);
        return 'reserved';
      },
      record: async (stored) => {
        if (diesAt === 'stored') return dead();
        await between();
        const as = { size: stored.length, sha256: sha256Hex(stored) };
        return run(worker, recordRenderedFile, { ...file, ...as }, store);
      },
      drop: () =>
        diesAt === 'never' ? run(worker, dropFileBytes, { entityId: E, fileId }, store) : dead(),
    }).then(
      (result) => result.outcome,
      (error: unknown) => error,
    );
    return { fileId, outcome };
  }

  it('over a quote being printed: the copy that still names the customer is dropped', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    // Without one, it is the quote's.
    const kept = await printed(store, await quoteOf(await customer()), () => Promise.resolve());
    expect(kept.outcome).toBe('stored');

    const { fileId, outcome } = await printed(store, quote, async () => {
      await erase({ kind: 'lead', id: c.lead });
    });
    expect(outcome).toMatchObject({ code: 'conflict' });
    expect(await pdfOf(quote)).toBeNull();
    expect(await row(fileId)).toMatchObject({ status: 'pending' });
    expect(store.objects.size).toBe(1);
  });

  it('over a quote being printed when it has not committed yet: the record waits for it', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    const under = await erasing({ kind: 'lead', id: c.lead });
    const printing = printed(store, quote, () => Promise.resolve());
    await new Promise((done) => setTimeout(done, 300));
    under.end();
    await under.committed;
    expect((await printing).outcome).toMatchObject({ code: 'conflict' });
    expect(await pdfOf(quote)).toBeNull();
    expect(store.objects.size).toBe(0);
  });

  const seenOf = async (fileId: string) => {
    const [found] = await asMigrator(
      (m) => m<{ seen: string | null }[]>`
        select scan_result ->> 'erasureSeen' as seen from files where id = ${fileId}`,
    );
    return found?.seen;
  };

  it('over a quote whose first try died with its bytes stored: the next try’s own paper is the quote’s', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    const nothing = () => Promise.resolve();
    const { fileId } = await printed(store, quote, nothing, { diesAt: 'stored' });
    expect(store.objects.size).toBe(1);
    await erase({ kind: 'lead', id: c.lead });
    // The queue delivers the job again: what it prints now names nobody.
    const { outcome } = await printed(store, quote, nothing, { fileId, bytes: OTHER });
    expect(outcome).toBe('stored');
    expect([...store.objects.values()].map((o) => sha256Hex(o.bytes))).toEqual([sha256Hex(OTHER)]);
    expect(await row(fileId)).toMatchObject({ status: 'ready', size: OTHER.length });
    expect(await pdfOf(quote)).toBe(fileId);
    expect(await seenOf(fileId)).toBeNull();
  });

  it('over a quote whose first try died: bytes stored under its mark are never recorded with a later one', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    const nothing = () => Promise.resolve();
    const { fileId } = await printed(store, quote, nothing, { diesAt: 'stored' });
    const first = await seenOf(fileId);
    expect(first).toEqual(expect.any(String));
    await erase({ kind: 'lead', id: c.lead });
    const seen = await executeQuery(worker, { entityIds: [E] }, (ctx) =>
      quoteErasureMark(ctx, E, quote),
    );
    expect(seen).not.toBe(first);
    const file = {
      ...paperOf(store, fileId),
      purpose: 'quote_pdf',
      key: uploadKey(E, 'quote_pdf', fileId, 'application/pdf'),
      quoteId: quote,
      erasureSeen: seen,
    };
    // Reserved again, the row still says how the customer stood when its bytes were made.
    await run(worker, recordRenderedFile, { ...file, awaitingBytes: true }, store);
    expect(await seenOf(fileId)).toBe(first);
    await expect(run(worker, recordRenderedFile, file, store)).rejects.toBeInstanceOf(
      StoredBytesMissing,
    );
    expect(await pdfOf(quote)).toBeNull();
    // The mark goes with the bytes it is of, and the next reservation writes its own.
    await run(worker, dropFileBytes, { entityId: E, fileId }, store);
    expect(await seenOf(fileId)).toBeNull();
    await run(worker, recordRenderedFile, { ...file, awaitingBytes: true }, store);
    expect(await seenOf(fileId)).toBe(seen);
  });

  it('over a quote whose first try died before any byte: the next try ends with its own paper', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    const nothing = () => Promise.resolve();
    const { fileId } = await printed(store, quote, nothing, { diesAt: 'reserved' });
    expect(store.objects.size).toBe(0);
    await erase({ kind: 'lead', id: c.lead });
    const { outcome } = await printed(store, quote, nothing, { fileId, bytes: OTHER });
    expect(outcome).toBe('stored');
    expect(await pdfOf(quote)).toBe(fileId);
    expect(store.objects.size).toBe(1);
  });

  it('and a copy recorded first is one it finds: no ready copy stands that the quote does not name', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const quote = await quoteOf(c);
    const { fileId, outcome } = await printed(store, quote, () => Promise.resolve());
    expect(outcome).toBe('stored');
    expect(await pdfOf(quote)).toBe(fileId);
    await erase({ kind: 'lead', id: c.lead });
    expect(await row(fileId)).toMatchObject({ deleted: true, due: true });
  });

  it('over a quote of a customer an erasure reached before: a later one of another person is seen too', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const second = await another(c);
    await another(c);
    await erase({ kind: 'contact', id: c.person });
    const reached = () =>
      asMigrator(
        (m) => m<{ at: string | null }[]>`
          select erasure_reached_at::text as at from accounts where id = ${c.account}`,
      );
    const first = await reached();
    expect(first[0]?.at).not.toBeNull();
    const quote = await quoteOf(c);
    const { outcome } = await printed(store, quote, async () => {
      // Their enquiry goes with them, and its quote's copies; the customer's own mark stays the first.
      await erase({ kind: 'contact', id: second });
    });
    const [lead] = await asMigrator(
      (m) => m<{ gone: boolean }[]>`
        select anonymised_at is not null as gone from opportunities where id = ${c.lead}`,
    );
    expect(await reached()).toEqual(first);
    expect(lead?.gone).toBe(true);
    expect(outcome).toMatchObject({ code: 'conflict' });
    expect(await pdfOf(quote)).toBeNull();
  });

  it('over a call’s recording, of the lead or of the person alone', async () => {
    const store = memoryFileStore(bucketOf());
    for (const [who, subject] of [
      ['the lead', (c: Customer) => ({ kind: 'lead', id: c.lead })],
      ['the person', (c: Customer) => ({ kind: 'contact', id: c.person })],
    ] as const) {
      const c = await customer();
      if (who === 'the person') {
        // Someone else belongs to the customer too, so the customer stays.
        await another(c);
      }
      const call = await callOf(c);
      const file = recordingOf(store, call);
      await run(worker, reserveFile, file);
      await store.put(file.key, PDF, 'audio/mpeg');
      const under = await erasing(subject(c));
      const attaching = attach(store, call);
      await new Promise((done) => setTimeout(done, 200));
      under.end();
      await under.committed;
      expect((await attaching).outcome, who).toBe('erased');
      // A report that comes later still is told the same.
      expect((await attach(store, call)).outcome, who).toBe('erased');
      expect(await row(call), who).toMatchObject({ status: 'pending' });
    }
    // With no erasure, the same call takes it.
    const call = await callOf(await customer());
    await run(worker, reserveFile, recordingOf(store, call));
    await store.put(recordingOf(store, call).key, PDF, 'audio/mpeg');
    expect((await attach(store, call)).outcome).toBe('attached');
    expect(await row(call)).toMatchObject({ status: 'ready' });
  });

  it('over a call’s recording: the customer is asked for before the call, as an erasure takes them', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const call = await callOf(c);
    await run(worker, reserveFile, recordingOf(store, call));
    await store.put(recordingOf(store, call).key, PDF, 'audio/mpeg');
    let attaching: Promise<{ outcome: string }> | undefined;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`select 1 from accounts where id = ${c.account} for update`;
        attaching = attach(store, call);
        await new Promise((done) => setTimeout(done, 300));
        // Whoever holds the customer gets the call: nobody who waits for the customer holds it.
        await tx`set local lock_timeout = '300ms'`;
        await tx`select 1 from provider_calls where id = ${call} for update`;
      }),
    );
    expect((await attaching)?.outcome).toBe('attached');
  });

  it('over a file the person sent on WhatsApp', async () => {
    const store = memoryFileStore(bucketOf());
    const { chat, messageId, file } = await sentPhoto(store);
    const { fileId, key } = file;
    await store.put(key, PDF, 'image/jpeg');
    const under = await erasing({ kind: 'contact', id: chat.contactId });
    const attaching = run(
      worker,
      attachWhatsAppMedia,
      { ...file, messageId, sticker: false },
      store,
    ).catch((error: unknown) => error);
    await new Promise((done) => setTimeout(done, 200));
    under.end();
    await under.committed;
    expect(await attaching).toMatchObject({
      code: 'conflict',
      details: { reason: 'whatsapp_media_taken' },
    });
    // The handler then drops it for good.
    await run(worker, dropFileBytes, { entityId: E, fileId, forGood: true }, store);
    expect(store.objects.size).toBe(0);
    expect(await row(fileId)).toMatchObject({ status: 'rejected' });
  });

  it('nor is a file whose row was refused meanwhile given to its message', async () => {
    const store = memoryFileStore(bucketOf());
    const { messageId, file } = await sentPhoto(store);
    await store.put(file.key, PDF, 'image/jpeg');
    await run(worker, dropFileBytes, { entityId: E, fileId: file.fileId, forGood: true }, store);
    await expect(
      run(worker, attachWhatsAppMedia, { ...file, messageId, sticker: false }, store),
    ).rejects.toMatchObject({ code: 'conflict', details: { reason: 'file_upload_mismatch' } });
    const [message] = await asMigrator(
      (m) => m<{ file: string | null }[]>`
        select file_id as file from whatsapp_messages where id = ${messageId}`,
    );
    expect(message?.file).toBeNull();
  });

  it('over a copy of the customer’s paper that waits for its bytes: the erasure takes the row', async () => {
    const store = memoryFileStore(bucketOf());
    const c = await customer();
    const fileId = newId();
    const key = uploadKey(E, 'customer_document', fileId, 'image/jpeg');
    // As `documents.intake.reserve_copy` leaves it: pending, and naming its customer.
    await asMigrator(
      (
        m,
      ) => m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                  status, account_id, created_by)
        values (${fileId}, ${E}, 'customer_document', ${store.bucket}, ${key}, 'whatsapp-document.jpeg',
                'image/jpeg', ${PDF.length}, ${sha256Hex(PDF)}, 'pending', ${c.account}, ${worker.id})`,
    );
    await erase({ kind: 'lead', id: c.lead });
    expect(await row(fileId)).toMatchObject({ status: 'pending', deleted: true, due: true });
    // Bytes that land after it are deleted by whoever stored them.
    await store.put(key, PDF, 'image/jpeg');
    await run(worker, dropFileBytes, { entityId: E, fileId, forGood: true }, store);
    expect(store.objects.size).toBe(0);
  });
});

describe('while the store is asked for the bytes, a write that needs the customer goes through', () => {
  /** The store answers a question after a moment, and says when it is asked. */
  function slowStore() {
    const store = memoryFileStore(bucketOf());
    let ask: () => void = () => undefined;
    const asked = new Promise<void>((done) => {
      ask = done;
    });
    const slow: FileStore = {
      ...store,
      head: async (key) => {
        ask();
        await new Promise((done) => setTimeout(done, 900));
        return store.head(key);
      },
    };
    return { store, slow, asked };
  }
  /** Each of these rows can be changed at once by somebody else. */
  const free = (rows: readonly (readonly [table: string, id: string])[]) =>
    asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local lock_timeout = '300ms'`;
        for (const [table, id] of rows) {
          await tx`select 1 from ${tx(table)} where id = ${id} for update`;
        }
      }),
    );

  it('of a quote’s paper: the customer and the quote', async () => {
    const { store, slow, asked } = slowStore();
    const c = await customer();
    const quote = await quoteOf(c);
    const fileId = newId();
    const file = {
      ...paperOf(store, fileId),
      purpose: 'quote_pdf',
      key: uploadKey(E, 'quote_pdf', fileId, 'application/pdf'),
      quoteId: quote,
      erasureSeen: await executeQuery(worker, { entityIds: [E] }, (ctx) =>
        quoteErasureMark(ctx, E, quote),
      ),
    };
    await run(worker, recordRenderedFile, { ...file, awaitingBytes: true }, store);
    await store.put(file.key, PDF, 'application/pdf');
    const recording = run(worker, recordRenderedFile, file, slow);
    await asked;
    await free([
      ['accounts', c.account],
      ['quotes', quote],
      ['opportunities', c.lead],
    ]);
    expect(await recording).toMatchObject({ status: 'ready' });
  });

  it('of a call’s recording: the customer, the person and the call', async () => {
    const { store, slow, asked } = slowStore();
    const c = await customer();
    const call = await callOf(c);
    const file = recordingOf(store, call);
    await run(worker, reserveFile, file);
    await store.put(file.key, PDF, 'audio/mpeg');
    const attaching = attach(slow, call);
    await asked;
    await free([
      ['accounts', c.account],
      ['contacts', c.person],
      ['provider_calls', call],
    ]);
    expect((await attaching).outcome).toBe('attached');
  });

  it('of a file sent on WhatsApp: the chat and its message', async () => {
    const { store, slow, asked } = slowStore();
    const { messageId, file } = await sentPhoto(store);
    await store.put(file.key, PDF, 'image/jpeg');
    const attaching = run<{ attached: boolean }>(
      worker,
      attachWhatsAppMedia,
      { ...file, messageId, sticker: false },
      slow,
    );
    await asked;
    const [message] = await asMigrator(
      (m) => m<{ thread: string }[]>`
        select thread_id as thread from whatsapp_messages where id = ${messageId}`,
    );
    await free([
      ['whatsapp_threads', message?.thread ?? ''],
      ['whatsapp_messages', messageId],
    ]);
    expect((await attaching).attached).toBe(true);
  });
});

describe('a deletion that the store may still carry out', () => {
  it('that comes after its row was refused for good finds the late bytes the next hour', async () => {
    const store = memoryFileStore(bucketOf());
    const { file } = await sentPhoto(store);
    const { entityId, fileId } = file;
    // The upload was ended at its limit, and the store finishes it after the row was refused.
    await run(worker, dropFileBytes, { entityId, fileId, forGood: true }, store);
    await store.put(file.key, PDF, 'image/jpeg');
    expect(await row(fileId)).toMatchObject({ status: 'rejected', marked: true });
    await sweep(store);
    expect(store.objects.size).toBe(0);
    expect(await row(fileId)).toMatchObject({ status: 'rejected', marked: false });
  });

  it('holds the next try for a minute, and then goes with it: a paper that is well is marked no more', async () => {
    const store = memoryFileStore(bucketOf());
    const file = paperOf(store, newId());
    const waiting = { ...file, awaitingBytes: true };
    await run(worker, recordRenderedFile, waiting, store);
    await store.put(file.key, PDF, 'application/pdf');
    await run(worker, recordRefusedFiles, { entityId: E, fileIds: [file.fileId] });
    for (const input of [waiting, file]) {
      await expect(run(worker, recordRenderedFile, input, store)).rejects.toMatchObject({
        code: 'integration_unavailable',
      });
    }
    expect(await row(file.fileId)).toMatchObject({ status: 'pending', marked: true });
    await asOwner(
      (tx) => tx`update files set delete_refused_since = now() - interval '61 seconds'
                  where id = ${file.fileId}`,
    );
    await run(worker, recordRenderedFile, waiting, store);
    expect(await run(worker, recordRenderedFile, file, store)).toMatchObject({ status: 'ready' });
    expect(await row(file.fileId)).toMatchObject({ status: 'ready', marked: false });
  });

  it('is begun by no one after eight seconds in all, so whoever wants the row gets it', async () => {
    const store = memoryFileStore(bucketOf());
    const file = {
      ...recordingOf(store),
      purpose: 'whatsapp_media',
      contentType: 'application/pdf',
    };
    const key = uploadKey(E, 'whatsapp_media', file.fileId, 'application/pdf');
    await run(worker, reserveFile, { ...file, key });
    const stem = key.replace('.pdf', '-checked');
    for (let page = 1; page <= 12; page += 1) {
      await store.put(`${stem}/p${String(page).padStart(4, '0')}.jpg`, PDF, 'image/jpeg');
    }
    let begun = 0;
    const slow: FileStore = {
      ...store,
      delete: async (k) => {
        begun += 1;
        await new Promise((done) => setTimeout(done, 3_500));
        await store.delete(k);
      },
    };
    const started = Date.now();
    const dropping = run(worker, dropFileBytes, { entityId: E, fileId: file.fileId }, slow).catch(
      (error: unknown) => error,
    );
    await new Promise((done) => setTimeout(done, 200));
    // As an erasure takes it: it would be refused after ten seconds.
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local lock_timeout = '10s'`;
        await tx`select 1 from files where id = ${file.fileId} for update`;
      }),
    );
    expect(Date.now() - started).toBeLessThan(9_500);
    expect(await dropping).toMatchObject({ code: 'integration_unavailable' });
    expect(begun).toBeLessThanOrEqual(3);
    // What is left goes the next time.
    await run(worker, dropFileBytes, { entityId: E, fileId: file.fileId }, store);
    expect(store.objects.size).toBe(0);
  }, 30_000);
});

describe('a file the store will not delete', () => {
  const refused = (bucket: string) =>
    executeQuery(
      principalFor('system:workers', []),
      { entityIds: [] },
      (ctx) => refusedFiles(ctx, bucket),
      { pool: 'app_user' },
    );

  it('is marked once with when it began, and counted by company and kind after two days', async () => {
    const store = memoryFileStore(bucketOf());
    const files = [recordingOf(store), recordingOf(store)];
    for (const file of files) await run(worker, reserveFile, file);
    const fileIds = files.map((file) => file.fileId);
    const updated = () =>
      asMigrator(
        (m) => m<{ at: Date; since: Date | null }[]>`
          select updated_at as at, delete_refused_since as since from files
           where id = any(${fileIds}::uuid[]) order by id`,
      );
    const before = await updated();
    expect(await run(worker, recordRefusedFiles, { entityId: E, fileIds })).toEqual({ marked: 2 });
    expect(await run(worker, recordRefusedFiles, { entityId: E, fileIds })).toEqual({ marked: 0 });
    // The mark says nothing new of the file: the hours its sweeps count go on.
    expect((await updated()).map((f) => f.at)).toEqual(before.map((f) => f.at));
    expect(await refused(store.bucket)).toEqual([]);
    await asOwner(
      (tx) => tx`update files set delete_refused_since = now() - interval '49 hours'
                where id = any(${fileIds}::uuid[])`,
    );
    const [company] = await asMigrator(
      (m) => m<{ code: string }[]>`select code from entities where id = ${E}`,
    );
    expect(await refused(store.bucket)).toEqual([
      { company: company?.code, kind: 'call_recording', files: 2 },
    ]);
    // Gone, it is counted no more.
    for (const fileId of fileIds) await run(worker, dropFileBytes, { entityId: E, fileId }, store);
    expect(await refused(store.bucket)).toEqual([]);
  });

  it('is marked by the worker alone, never by a person of the company', async () => {
    const store = memoryFileStore(bucketOf());
    const file = recordingOf(store);
    await run(worker, reserveFile, file);
    const input = { entityId: E, fileIds: [file.fileId] };
    await expect(run(exec, recordRefusedFiles, input)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(exec, ({ tx }) =>
        tx.execute(`update files set delete_refused_since = now() where id = '${file.fileId}'`),
      ),
    ).resolves.toMatchObject({ count: 0 });
    await expect(
      executeQuery(exec, { entityIds: [E] }, (ctx) => refusedFiles(ctx, store.bucket), {
        pool: 'app_user',
      }),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    expect(await row(file.fileId)).toMatchObject({ marked: false });
  });
});

describe('the round of stored files, its two writes', () => {
  const step = (bucket: string) => ({
    bucket,
    startedAt: new Date().toISOString(),
    resumeKey: null,
    counts: {
      listed: 201,
      recorded: 200,
      young: 0,
      unknown: 0,
      unrecorded: { quote_pdf: 1 },
      deleted: {},
      refused: {},
    },
    deleted: 0,
    refused: 0,
    owned: true,
  });

  it('are the worker’s alone: a step of no company, a deletion of the key’s own', async () => {
    const store = memoryFileStore(bucketOf());
    for (const who of [exec, principalFor('agent:chief', [E])]) {
      await expect(run(who, recordStoredRound, step(store.bucket))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
    const platform = principalFor('system:workers', [], { id: worker.id });
    expect(await run(platform, recordStoredRound, step(store.bucket))).toEqual({
      finished: true,
      round: 1,
      stopped: null,
      files: 1,
    });
    for (const who of [exec, principalFor('agent:chief', [E])]) {
      await expect(
        run(who, checkStoredRound, { bucket: store.bucket, storeRound: null }),
      ).rejects.toMatchObject({ code: 'forbidden' });
    }
    // The store holds the number of this very round: nothing is amiss.
    expect(await run(platform, checkStoredRound, { bucket: store.bucket, storeRound: 1 })).toEqual({
      stopped: null,
      round: 1,
    });

    const id = newId();
    const key = `${String(E)}/quote_pdf/${id}.pdf`;
    await store.put(key, PDF, 'application/pdf');
    const input = {
      entityId: E,
      bucket: store.bucket,
      key,
      storedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    };
    await expect(run(exec, deleteUnheldFile, input, store)).rejects.toMatchObject({
      code: 'forbidden',
    });
    // A company outside the request.
    const elsewhere = await createTestPrincipal('system:workers', [2]);
    await expect(run(elsewhere, deleteUnheldFile, input, store)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(await run(elsewhere, deleteUnheldFile, { ...input, entityId: 2 }, store)).toEqual({
      deleted: false,
    });
    await expect(run(worker, deleteUnheldFile, input)).rejects.toMatchObject({ code: 'internal' });
    expect(await store.get(key)).toBeDefined();
    expect(await run(worker, deleteUnheldFile, input, store)).toEqual({ deleted: true });
    expect(await store.get(key)).toBeUndefined();
  });

  it('delete nothing recorded of a file the store keeps', async () => {
    const store = memoryFileStore(bucketOf());
    const platform = principalFor('system:workers', [], { id: worker.id });
    await run(platform, recordStoredRound, step(store.bucket));
    const id = newId();
    const refusing: FileStore = { ...store, delete: () => Promise.reject(new Error('kept')) };
    await expect(
      run(
        worker,
        deleteUnheldFile,
        {
          entityId: E,
          bucket: store.bucket,
          key: `${String(E)}/quote_pdf/${id}.pdf`,
          storedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        },
        refusing,
      ),
    ).rejects.toThrow('kept');
    const audited = await asMigrator(
      (m) => m<{ outcome: string }[]>`
        select outcome from audit_logs where command = 'files.unheld.delete' and aggregate_id = ${id}`,
    );
    expect(audited).toEqual([]);
  });

  it('tell every Executive once that a round has stopped, in the first of their companies', async () => {
    const store = memoryFileStore(bucketOf());
    const platform = principalFor('system:workers', [], { id: worker.id });
    const staff = async (roles: Parameters<typeof createTestUser>[0], status = 'active') =>
      (await createTestUser(roles, { status })).id;
    const both = await staff([
      { entityId: 1, roleKey: 'executive' },
      { entityId: 2, roleKey: 'executive' },
    ]);
    const second = await staff([{ entityId: 2, roleKey: 'executive' }]);
    const others = [
      await staff([{ entityId: 1, roleKey: 'general_manager' }]),
      await staff([{ entityId: 1, roleKey: 'accounts' }]),
      await staff([{ entityId: 1, roleKey: 'executive' }], 'suspended'),
    ];
    const counts = { ...step(store.bucket).counts, unrecorded: { quote_pdf: 3 } };
    expect(await run(platform, recordStoredRound, { ...step(store.bucket), counts })).toMatchObject(
      { stopped: 'too_many', files: 3 },
    );
    const [stop] = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from retention_runs where job = 'stored-files-stop' and bucket = ${store.bucket}`,
    );
    const told = async (entityId: number) => {
      const batch = await run<NoticeBatchDto>(
        principalFor('system:workers', [entityId], { id: worker.id }),
        scanNotices,
        { entityId },
      );
      return batch.notices.filter((n) => n.subjectId === stop?.id);
    };
    const first = await told(1);
    expect(first.map((n) => n.userId)).toContain(both);
    for (const n of first) {
      expect(n).toMatchObject({ type: 'stored_files_stopped', payload: {} });
      expect([...others, second]).not.toContain(n.userId);
    }
    const next = (await told(2)).map((n) => n.userId);
    expect(next).toContain(second);
    expect(next).not.toContain(both);
    expect([...(await told(1)), ...(await told(2))]).toEqual([]);
    // Over, nobody else is told. The word is for every company, and an Executive's own.
    const late = await staff([{ entityId: 1, roleKey: 'executive' }]);
    const word = { stopId: stop?.id, files: 3, reason: 'Looked through with the developer' };
    await expect(
      run(await createTestPrincipal('general_manager'), releaseStoredRound, word),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(run(worker, releaseStoredRound, word)).rejects.toMatchObject({
      code: 'forbidden',
    });
    await expect(
      executeCommand(exec, { entityIds: [E] }, releaseStoredRound, word),
    ).rejects.toMatchObject({ code: 'forbidden', details: { reason: 'config_group_scope' } });
    await run(exec, releaseStoredRound, word);
    expect((await told(1)).map((n) => n.userId)).not.toContain(late);
  });
});
