import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asOutboxPublisher,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  principalFor,
  stageId,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setPrivacyContact } from '../../src/commands/privacy/contact';
import {
  duePrivacyExports,
  expirePrivacyExports,
  privacyExportKey,
  privacyExportRecords,
  recordPrivacyExport,
} from '../../src/commands/privacy/export';
import {
  closePrivacyIncident,
  notePrivacyIncident,
  notifyPrivacyIncident,
  recordPrivacyIncident,
} from '../../src/commands/privacy/incidents';
import {
  answerPrivacyRequest,
  erasePrivacyRequest,
  exportPrivacyRequest,
  logPrivacyRequest,
  privacyRequestDueOn,
  refusePrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';

afterAll(closeDb);

/**
 * DP1's commands (docs/runs/phase7/dp1-privacy-rights.md): a person's rights requests logged,
 * taken in hand, answered or refused by the Executive alone (privacy.write) in the request's
 * company, an access request answered only once its export is built, and the export recorded by
 * the worker principal alone (privacy.export.build) with its counts; the incident register; the
 * grievance contact. Each is refused to the General Manager, who only reads, and outside the
 * request's companies.
 */

const tag = newId().slice(-8).toUpperCase();
const account = newId();
const contact = newId();
const lead = newId();
const employee = newId();
let exec: Principal;
let gm: Principal;
let workers: Principal;

interface Changed {
  id: string;
  entityId: number;
  state: string;
}

function run<T = Changed>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function failure(
  promise: Promise<unknown>,
): Promise<{ code: string | undefined; reason: string | undefined }> {
  try {
    await promise;
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: string } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected the command to fail');
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [1]);
  workers = await createTestPrincipal('system:workers', [1]);
  const pipeline = PIPELINE_SEED[0]?.id ?? '';
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`Privacy farm ${tag}`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${account}, 1, ${exec.id})`;
      await tx`insert into contacts (id, name, created_by)
        values (${contact}, ${`Privacy person ${tag}`}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${contact}, 'owner', ${exec.id})`;
      await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
        values (${lead}, 1, ${account}, ${pipeline}, ${stageId(1, 1)}, ${exec.id})`;
      await tx`insert into employees (id, entity_id, name, joined_on, created_by)
        values (${employee}, 1, ${`Privacy staff ${tag}`}, '2025-04-01', ${exec.id})`;
    }),
  );
});

const log = (kind: string, subject: { kind: string; id: string }, entityId = 1) => ({
  entityId,
  kind,
  subject,
  receivedOn: '2026-11-25',
  details: 'Asked by letter',
});

describe('every privacy command', () => {
  it.each<[string, AnyCommand, unknown]>([
    ['privacy.request.log', logPrivacyRequest, log('grievance', { kind: 'lead', id: lead })],
    ['privacy.request.start', startPrivacyRequest, { entityId: 1, requestId: newId() }],
    [
      'privacy.request.answer',
      answerPrivacyRequest,
      { entityId: 1, requestId: newId(), answer: 'Done' },
    ],
    [
      'privacy.request.refuse',
      refusePrivacyRequest,
      { entityId: 1, requestId: newId(), refusedReason: 'Not ours' },
    ],
    ['privacy.request.export', exportPrivacyRequest, { entityId: 1, requestId: newId() }],
    [
      'privacy.request.erase',
      erasePrivacyRequest,
      { entityId: 1, requestId: newId(), confirm: true },
    ],
    [
      'privacy.incident.record',
      recordPrivacyIncident,
      {
        entityId: 1,
        detectedAt: '2026-11-01T00:00:00Z',
        nature: 'A lost file',
        recordsAffected: 1,
      },
    ],
    [
      'privacy.incident.notify',
      notifyPrivacyIncident,
      { entityId: 1, incidentId: newId(), party: 'people', notifiedAt: '2026-11-01T00:00:00Z' },
    ],
    [
      'privacy.incident.note',
      notePrivacyIncident,
      { entityId: 1, incidentId: newId(), note: 'A step' },
    ],
    [
      'privacy.incident.close',
      closePrivacyIncident,
      { entityId: 1, incidentId: newId(), note: 'Over' },
    ],
    [
      'privacy.contact.set',
      setPrivacyContact,
      { entityId: 1, name: 'Officer', email: 'officer@shakti.test', phone: '9800000001' },
    ],
  ])(
    '%s is refused to the General Manager, and to an Executive acting for another company',
    async (_name, command, input) => {
      expect(await failure(run(gm, command, input))).toMatchObject({ code: 'forbidden' });
      // The Executive acts for company 2 only; the input names company 1, outside the request.
      expect(await failure(run(principalFor('executive', [2]), command, input))).toMatchObject({
        code: 'forbidden',
      });
    },
  );
});

describe('privacy.request.log', () => {
  it('logs a request about a lead, due by the named default', async () => {
    const made = await run(exec, logPrivacyRequest, log('grievance', { kind: 'lead', id: lead }));
    expect(made.state).toBe('received');
    const [row] = await asMigrator(
      (m) => m<{ due_on: string; subject_kind: string }[]>`
        select due_on::text, subject_kind from privacy_requests where id = ${made.id}`,
    );
    expect(row).toEqual({ due_on: privacyRequestDueOn('2026-11-25'), subject_kind: 'lead' });
    expect(privacyRequestDueOn('2026-11-25')).toBe('2026-12-25');
  });

  it('is refused to the General Manager, and outside the request’s companies', async () => {
    expect(
      await failure(run(gm, logPrivacyRequest, log('grievance', { kind: 'lead', id: lead }))),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(
        run(
          principalFor('executive', [2]),
          logPrivacyRequest,
          log('grievance', { kind: 'lead', id: lead }),
        ),
      ),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('refuses a person the company does not know, and a day still to come', async () => {
    expect(
      await failure(run(exec, logPrivacyRequest, log('access', { kind: 'lead', id: lead }, 2))),
    ).toMatchObject({ code: 'not_found', reason: 'privacy_subject_missing' });
    expect(
      await failure(
        run(exec, logPrivacyRequest, {
          ...log('access', { kind: 'contact', id: contact }),
          receivedOn: '2099-01-01',
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', reason: 'privacy_received_in_future' });
  });
});

describe('a request’s steps', () => {
  it('takes a grievance in hand, then answers it', async () => {
    const made = await run(
      exec,
      logPrivacyRequest,
      log('grievance', { kind: 'contact', id: contact }),
    );
    expect(
      await failure(run(gm, startPrivacyRequest, { entityId: 1, requestId: made.id })),
    ).toMatchObject({ code: 'forbidden' });
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
    const done = await run(exec, answerPrivacyRequest, {
      entityId: 1,
      requestId: made.id,
      answer: 'We stopped the calls and told the caller.',
    });
    expect(done.state).toBe('answered');
    expect(
      await failure(
        run(exec, refusePrivacyRequest, {
          entityId: 1,
          requestId: made.id,
          refusedReason: 'Too late',
        }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_request_transition_not_allowed' });
  });

  it('refuses a request with the reason the person is told', async () => {
    const made = await run(
      exec,
      logPrivacyRequest,
      log('correction', { kind: 'employee', id: employee }),
    );
    const done = await run(exec, refusePrivacyRequest, {
      entityId: 1,
      requestId: made.id,
      refusedReason: 'We could not confirm who asked.',
    });
    expect(done.state).toBe('refused');
  });
});

describe('an access request’s export', () => {
  it('is asked for only on an access request in hand, then built and recorded by the worker', async () => {
    const made = await run(exec, logPrivacyRequest, log('access', { kind: 'lead', id: lead }));
    const ref = { entityId: 1, requestId: made.id };
    expect(await failure(run(exec, exportPrivacyRequest, ref))).toMatchObject({
      code: 'conflict',
      reason: 'privacy_request_not_in_progress',
    });
    await run(exec, startPrivacyRequest, ref);
    expect(
      await failure(run(exec, answerPrivacyRequest, { ...ref, answer: 'Here is your copy.' })),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_export_missing' });
    expect(await failure(run(gm, exportPrivacyRequest, ref))).toMatchObject({ code: 'forbidden' });

    const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, ref);
    const events = await asOutboxPublisher(
      (m) => m<{ type: string; payload: { fileId: string } }[]>`
        select type, payload_json as payload from outbox_events where aggregate_id = ${made.id}`,
    );
    expect(events.map((e) => e.type)).toEqual(['privacy.export.requested']);
    expect(events[0]?.payload.fileId).toBe(asked.fileId);

    // The worker reads the person's records; the Executive may not.
    const records = await asPrincipal(workers, ({ tx }) =>
      privacyExportRecords({ tx }, 1, made.id, asked.fileId),
    );
    expect(records?.customers).toHaveLength(1);
    expect(records?.leads).toHaveLength(1);
    expect(records?.people).toHaveLength(1);
    await expect(
      asPrincipal(exec, ({ tx }) => privacyExportRecords({ tx }, 1, made.id, asked.fileId)),
    ).rejects.toThrow();

    const stored = {
      entityId: 1,
      requestId: made.id,
      fileId: asked.fileId,
      bucket: 'local',
      key: privacyExportKey(1, asked.fileId),
      name: 'Records.zip',
      size: 120,
      sha256: 'c'.repeat(64),
      counts: { people: 1, customers: 1, leads: 1 },
    };
    expect(await failure(run(exec, recordPrivacyExport, stored))).toMatchObject({
      code: 'forbidden',
    });
    // A worker acting for another company records nothing of company 1.
    expect(
      await failure(run(principalFor('system:workers', [2]), recordPrivacyExport, stored)),
    ).toMatchObject({ code: 'forbidden' });
    const recorded = await run<{ attached: boolean; rows: number }>(
      workers,
      recordPrivacyExport,
      stored,
    );
    expect(recorded).toMatchObject({ attached: true, rows: 3 });
    // A delivery that runs again changes nothing.
    expect(await run(workers, recordPrivacyExport, stored)).toMatchObject({ attached: true });
    const [auditRow] = await asMigrator(
      (m) => m<{ after: { exportRows: number; exportParts: number } }[]>`
        select after_json as after from audit_logs
         where aggregate_id = ${made.id} and command = 'privacy.export.record'
         order by created_at limit 1`,
    );
    expect(auditRow?.after).toMatchObject({ exportRows: 3, exportParts: 3 });

    const done = await run(exec, answerPrivacyRequest, { ...ref, answer: 'Here is your copy.' });
    expect(done.state).toBe('answered');
  });

  it('is never asked for on a request of another kind', async () => {
    const made = await run(
      exec,
      logPrivacyRequest,
      log('erasure', { kind: 'contact', id: contact }),
    );
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
    expect(
      await failure(run(exec, exportPrivacyRequest, { entityId: 1, requestId: made.id })),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_export_not_access' });
    expect(
      await failure(
        run(exec, answerPrivacyRequest, { entityId: 1, requestId: made.id, answer: 'Done.' }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_erasure_missing' });
  });
});

describe('privacy.export.expire', () => {
  it('removes the exports no one may open any more, by the worker alone, one company at a time', async () => {
    const expired = newId();
    const stray = newId();
    const live = newId();
    const request = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        for (const id of [expired, stray, live]) {
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
            values (${id}, 1, 'privacy_export', 'local', ${privacyExportKey(1, id)}, 'Records.zip',
                    'application/zip', 10, ${'e'.repeat(64)}, 'ready', ${workers.id})`;
        }
        await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                   received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id,
                   export_file_id, export_expires_at, export_counts, created_by)
          values (${request}, 1, 'access', 'contact', ${contact}, 'Expired copy', '2026-11-01', '2026-12-01',
                  'in_progress', ${exec.id}, now(), ${expired}, ${expired}, now() - interval '1 minute',
                  '{}'::jsonb, ${exec.id})`;
        await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                   received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id,
                   export_file_id, export_expires_at, export_counts, created_by)
          values (${newId()}, 1, 'access', 'contact', ${contact}, 'Live copy', '2026-11-01', '2026-12-01',
                  'in_progress', ${exec.id}, now(), ${live}, ${live}, now() + interval '1 day',
                  '{}'::jsonb, ${exec.id})`;
      }),
    );
    const named = { fileIds: [expired, stray, live] };
    expect(await failure(run(exec, expirePrivacyExports, named))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(run(principalFor('system:workers', [1, 2]), expirePrivacyExports, named)),
    ).toMatchObject({ code: 'forbidden' });
    // Which are due, with their keys: the expired one and the one no case names, not the live one.
    const due = await asPrincipal(workers, (ctx) => duePrivacyExports(ctx, 1, 500));
    expect(due).toEqual(
      expect.arrayContaining([
        { fileId: expired, key: privacyExportKey(1, expired) },
        { fileId: stray, key: privacyExportKey(1, stray) },
      ]),
    );
    expect(due.map((d) => d.fileId)).not.toContain(live);
    // Naming the live one too marks only the due ones.
    const swept = await run<{ expired: number }>(workers, expirePrivacyExports, named);
    expect(swept.expired).toBe(2);
    const rows = await asMigrator(
      (m) => m<{ id: string; gone: boolean }[]>`
        select id, deleted_at is not null as gone from files where id in (${expired}, ${stray}, ${live})`,
    );
    expect(Object.fromEntries(rows.map((r) => [r.id, r.gone]))).toEqual({
      [expired]: true,
      [stray]: true,
      [live]: false,
    });
  });
});

describe('the incident register', () => {
  it('records an incident with its deadlines, who was told once each, steps and its close', async () => {
    const detectedAt = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const input = {
      entityId: 1,
      detectedAt,
      nature: 'A sheet went to the wrong dealer',
      recordsAffected: 12,
    };
    expect(await failure(run(gm, recordPrivacyIncident, input))).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(run(principalFor('executive', [2]), recordPrivacyIncident, input)),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(
        run(exec, recordPrivacyIncident, { ...input, detectedAt: '2099-01-01T00:00:00Z' }),
      ),
    ).toMatchObject({ reason: 'privacy_time_in_future' });
    const made = await run<{ id: string }>(exec, recordPrivacyIncident, input);
    const [row] = await asMigrator(
      (m) => m<{ hours: number }[]>`
        select extract(epoch from board_due_at - detected_at)::int / 3600 as hours
          from privacy_incidents where id = ${made.id}`,
    );
    expect(row?.hours).toBe(72);
    const ref = { entityId: 1, incidentId: made.id };
    expect(
      await failure(
        run(exec, notifyPrivacyIncident, {
          ...ref,
          party: 'board',
          notifiedAt: '2020-01-01T00:00:00Z',
        }),
      ),
    ).toMatchObject({ reason: 'privacy_time_before_detected' });
    const told = { ...ref, party: 'board', notifiedAt: new Date().toISOString() };
    await run(exec, notifyPrivacyIncident, told);
    expect(await failure(run(exec, notifyPrivacyIncident, told))).toMatchObject({
      reason: 'privacy_incident_already_told',
    });
    await run(exec, notePrivacyIncident, { ...ref, note: 'Asked the dealer to delete the sheet' });
    const closed = await run<{ closed: boolean }>(exec, closePrivacyIncident, {
      ...ref,
      note: 'The dealer confirmed the sheet is deleted',
    });
    expect(closed.closed).toBe(true);
    const [steps] = await asMigrator(
      (m) =>
        m<
          { n: number }[]
        >`select jsonb_array_length(steps_json) as n from privacy_incidents where id = ${made.id}`,
    );
    expect(steps?.n).toBe(2);
    expect(
      await failure(run(exec, notePrivacyIncident, { ...ref, note: 'Late step' })),
    ).toMatchObject({
      code: 'conflict',
      reason: 'privacy_incident_closed',
    });
  });
});

describe('privacy.request.erase', () => {
  /** A customer of company 1 with one person, a phone, a note and a lead, made for each case. */
  async function customer(): Promise<{ account: string; person: string; lead: string }> {
    const ids = { account: newId(), person: newId(), lead: newId() };
    const pipeline = PIPELINE_SEED[0]?.id ?? '';
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, gstin, created_by)
          values (${ids.account}, 'farm', ${`Erase farm ${tag}`}, '08ABCDE1234F1Z5', ${exec.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${ids.account}, 1, ${exec.id})`;
        await tx`insert into contacts (id, name, email, created_by)
          values (${ids.person}, ${`Erase person ${tag}`}, 'erase@shakti.test', ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${ids.account}, ${ids.person}, 'owner', ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, created_by)
          values (${newId()}, ${ids.person}, ${`+9197${String(Date.now()).slice(-8)}`}, ${exec.id})`;
        await tx`insert into consents (id, contact_id, channel, purpose, source, text_version, given_at, created_by)
          values (${newId()}, ${ids.person}, 'call', 'service', 'walk_in_form', 'v1', now(), ${exec.id})`;
        await tx`insert into activities (id, entity_id, account_id, type, actor_principal_id, body)
          values (${newId()}, 1, ${ids.account}, 'note', ${exec.id}, 'Prefers evening calls')`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
          values (${ids.lead}, 1, ${ids.account}, ${pipeline}, ${stageId(1, 1)}, ${exec.id})`;
      }),
    );
    return ids;
  }

  async function inHand(subject: { kind: string; id: string }): Promise<string> {
    const made = await run(exec, logPrivacyRequest, log('erasure', subject));
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
    return made.id;
  }

  it('erases a customer with no transaction whole, keeping the consents and the audit trail', async () => {
    const ids = await customer();
    const requestId = await inHand({ kind: 'lead', id: ids.lead });
    const ref = { entityId: 1, requestId, confirm: true };
    expect(await failure(run(gm, erasePrivacyRequest, ref))).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(
        run(principalFor('executive', [2]), erasePrivacyRequest, { ...ref, entityId: 2 }),
      ),
    ).toMatchObject({ code: 'not_found' });
    expect(await failure(run(exec, erasePrivacyRequest, { ...ref, confirm: false }))).toMatchObject(
      { code: 'validation_failed' },
    );
    const done = await run<{
      erasure: { erased: Record<string, number>; kept: { record: string }[] };
    }>(exec, erasePrivacyRequest, ref);
    expect(done.erasure.erased).toMatchObject({
      people: 1,
      phones: 1,
      notes: 1,
      customers: 1,
      leads: 1,
    });
    expect(done.erasure.kept.map((k) => k.record)).toEqual(['consents', 'audit_trail']);
    const [row] = await asMigrator(
      (m) => m<
        {
          name: string;
          gstin: string | null;
          anonymised: boolean;
          person: string;
          phones: number;
        }[]
      >`
        select a.name, a.gstin, a.anonymised_at is not null as anonymised, c.name as person,
               (select count(*)::int from contact_phones p where p.contact_id = c.id) as phones
          from accounts a, contacts c where a.id = ${ids.account} and c.id = ${ids.person}`,
    );
    expect(row).toEqual({ name: '', gstin: null, anonymised: true, person: '', phones: 0 });
    // Erased once: it cannot run again, and the request can now be answered.
    expect(await failure(run(exec, erasePrivacyRequest, ref))).toMatchObject({
      code: 'conflict',
      reason: 'privacy_already_erased',
    });
    const answered = await run(exec, answerPrivacyRequest, {
      entityId: 1,
      requestId,
      answer: 'Your records are erased; we keep the record of your consent.',
    });
    expect(answered.state).toBe('answered');
  });

  it('keeps a customer the law keeps, with its name and GSTIN, and says why', async () => {
    const ids = await customer();
    await asMigrator(
      (
        m,
      ) => m`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, created_by)
        values (${newId()}, 1, ${`PV${tag}/1`}, ${ids.account}, 'No water flow', 'raised', ${exec.id})`,
    );
    const requestId = await inHand({ kind: 'contact', id: ids.person });
    const done = await run<{ erasure: { kept: { record: string; reason: string }[] } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true },
    );
    expect(done.erasure.kept).toEqual(
      expect.arrayContaining([
        { record: 'customer', count: 1, reason: 'tax_records' },
        { record: 'warranty_claims', count: 1, reason: 'warranty' },
      ]),
    );
    const [row] = await asMigrator(
      (m) => m<{ name: string; gstin: string | null; person: string }[]>`
        select a.name, a.gstin, c.name as person from accounts a, contacts c
         where a.id = ${ids.account} and c.id = ${ids.person}`,
    );
    expect(row).toEqual({ name: `Erase farm ${tag}`, gstin: '08ABCDE1234F1Z5', person: '' });
  });

  it('erases only an erasure request in hand', async () => {
    const ids = await customer();
    const access = await run(
      exec,
      logPrivacyRequest,
      log('access', { kind: 'lead', id: ids.lead }),
    );
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: access.id });
    expect(
      await failure(
        run(exec, erasePrivacyRequest, { entityId: 1, requestId: access.id, confirm: true }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_erasure_not_erasure' });
    const waiting = await run(
      exec,
      logPrivacyRequest,
      log('erasure', { kind: 'lead', id: ids.lead }),
    );
    expect(
      await failure(
        run(exec, erasePrivacyRequest, { entityId: 1, requestId: waiting.id, confirm: true }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_request_not_in_progress' });
  });
});

describe('privacy.contact.set', () => {
  it('sets and changes the company’s grievance officer, by the Executive alone', async () => {
    const input = {
      entityId: 3,
      name: 'Grievance officer',
      email: `g-${tag.toLowerCase()}@shakti.test`,
      phone: '98000 00003',
    };
    expect(
      await failure(run(principalFor('general_manager', [3]), setPrivacyContact, input)),
    ).toMatchObject({
      code: 'forbidden',
    });
    expect(
      await failure(run(principalFor('executive', [1]), setPrivacyContact, input)),
    ).toMatchObject({
      code: 'forbidden',
    });
    const set = await run<{ phone: string }>(exec, setPrivacyContact, input);
    expect(set.phone).toBe('+919800000003');
    const changed = await run<{ name: string }>(exec, setPrivacyContact, {
      ...input,
      name: 'New officer',
    });
    expect(changed.name).toBe('New officer');
    await asMigrator(
      (m) => m`delete from privacy_contacts where entity_id = 3 and email = ${input.email}`,
    );
  });
});
