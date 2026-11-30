import { newId, type DeliveredEvent, type Principal } from '@shakti/contracts';
import { closeOutboxDb } from '@shakti/db/outbox';
import { asMigrator, asPrincipal, closeDb, createTestPrincipal } from '@shakti/db/testing';
import { memoryFileStore, verhoeffCheckDigit } from '@shakti/domain';
import { sql } from 'drizzle-orm';
import { inflateRawSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPrivacyExportJob } from '../src/workers/privacy/export-event';

// DP1's export worker (docs/runs/phase7/dp1-privacy-rights.md, point 2) on real Postgres: the
// worker principal reads the person's records through the definer, writes them masked as the
// screens mask them into a ZIP, stores it under the file's own key and records it on the request
// with its counts; the Executive then opens it with privacy.read. A repeat builds nothing, and a
// request that asked for another file since builds nothing for the old one.

afterAll(async () => {
  await closeDb();
  await closeOutboxDb();
});

const tag = newId().slice(-8).toUpperCase();
const AADHAAR = `34567890123${verhoeffCheckDigit('34567890123')}`;
const PHONE = `+9198${String(Date.now()).slice(-8)}`;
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

function event(file: string): DeliveredEvent {
  return {
    id: newId(),
    sequence: '1',
    type: 'privacy.export.requested',
    entityId: 1,
    aggregateType: 'privacy_request',
    aggregateId: request,
    payload: { fileId: file, v: 1 },
  };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1]);
  workers = await createTestPrincipal('system:workers', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, gstin, created_by)
        values (${account}, 'farm', ${`Export farm ${tag}`}, '08ABCDE1234F1Z5', ${exec.id})`;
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
    expect(everything).not.toContain('08ABCDE1234F1Z5');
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
