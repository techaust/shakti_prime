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
  testGstin,
  testPhone,
  testTag,
  tierId,
  whatsappChannel,
  whatsappCustomer,
  whatsappMediaMessage,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { mergeCustomers, unmergeCustomers } from '../../src/commands/crm/merges';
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
  choosePrivacyItem,
  erasePrivacyRequest,
  exportPrivacyRequest,
  logPrivacyRequest,
  privacyRequestDueOn,
  refusePrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listPrivacyItems } from '../../src/queries/privacy/items';
import { getPrivacyContact } from '../../src/queries/privacy/privacy';
import { toldOf } from '../as-read-press';
import { heldCommand, meets } from '../held-command';
import { expectHeldToPage } from '../held-to-page';
import { seenNow, onePerson } from './erasure-support';
import { storeHolding } from '../fixtures/stored-bytes';

afterAll(closeDb);

/**
 * DP1's commands (docs/runs/phase7/dp1-privacy-rights.md): a person's rights requests logged,
 * taken in hand, answered or refused by the Executive alone (privacy.write) in the request's
 * company, an access request answered only once its export is built, and the export recorded by
 * the worker principal alone (privacy.export.build) with its counts; the incident register; the
 * grievance contact. Each is refused to the General Manager, who only reads, and outside the
 * request's companies.
 */

const tag = testTag(8).toUpperCase();
/** A number of this run for its price list's price, never part of a name. */
const seed = Number.parseInt(newId().slice(-6), 16);
const { gstin: GSTIN } = testGstin('08');
const account = newId();
const contact = newId();
const lead = newId();
const employee = newId();
/** An archived price list of this run's own, which only this file's quotes name. */
const priceList = newId();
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
    runCommand(command, { context, audit, outbox, fileStore: storeHolding(input) }, input),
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
      await tx`insert into price_lists (id, tier_id, entity_id, version, effective_from, archived_at)
        values (${priceList}, ${tierId('dealer')}, 1, ${200000 + (seed % 800000)},
                '2090-01-01', now())`;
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
      { entityId: 1, requestId: newId(), confirm: true, seen: null },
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
      {
        entityId: 1,
        name: 'Officer',
        email: 'officer@shakti.test',
        phone: '9800000001',
        seen: { name: null, email: null, phone: null },
      },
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

describe('the audit trail of the privacy commands', () => {
  it('records kinds, states and lengths, never the details, the answer, a reason or a note', async () => {
    const secret = `Secret ${tag}`;
    const made = await run(exec, logPrivacyRequest, {
      ...log('grievance', { kind: 'contact', id: contact }),
      details: `${secret} details`,
    });
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
    await run(exec, answerPrivacyRequest, {
      entityId: 1,
      requestId: made.id,
      answer: `${secret} answer`,
    });
    const refused = await run(
      exec,
      logPrivacyRequest,
      log('access', { kind: 'contact', id: contact }),
    );
    await run(exec, refusePrivacyRequest, {
      entityId: 1,
      requestId: refused.id,
      refusedReason: `${secret} reason`,
    });
    const incident = await run<{ id: string }>(exec, recordPrivacyIncident, {
      entityId: 1,
      detectedAt: new Date(Date.now() - 60_000).toISOString(),
      nature: `${secret} nature`,
      recordsAffected: 1,
    });
    await run(exec, notePrivacyIncident, {
      entityId: 1,
      incidentId: incident.id,
      note: `${secret} note`,
    });
    await run(exec, closePrivacyIncident, {
      entityId: 1,
      incidentId: incident.id,
      note: `${secret} close`,
    });
    const rows = await asMigrator(
      (m) => m<{ command: string; input: unknown; before: unknown; after: unknown }[]>`
        select command, input_json as input, before_json as before, after_json as after
          from audit_logs where aggregate_id in (${made.id}, ${refused.id}, ${incident.id})
         order by created_at`,
    );
    expect(rows.map((r) => r.command)).toEqual(
      expect.arrayContaining([
        'privacy.request.log',
        'privacy.request.start',
        'privacy.request.answer',
        'privacy.request.refuse',
        'privacy.incident.record',
        'privacy.incident.note',
        'privacy.incident.close',
      ]),
    );
    expect(JSON.stringify(rows)).not.toContain(secret);
    const answer = rows.find((r) => r.command === 'privacy.request.answer');
    expect(answer?.input).toMatchObject({ answerLength: `${secret} answer`.length });
    const reason = rows.find((r) => r.command === 'privacy.request.refuse');
    expect(reason?.input).toMatchObject({ reasonLength: `${secret} reason`.length });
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
          values (${ids.account}, 'farm', ${`Erase farm ${tag}`}, ${GSTIN}, ${exec.id})`;
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${ids.account}, 1, ${exec.id})`;
        await tx`insert into contacts (id, name, email, created_by)
          values (${ids.person}, ${`Erase person ${tag}`}, 'erase@shakti.test', ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${ids.account}, ${ids.person}, 'owner', ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, created_by)
          values (${newId()}, ${ids.person}, ${`+91${testPhone()}`}, ${exec.id})`;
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
    const ref = { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) };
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
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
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
    expect(row).toEqual({ name: `Erase farm ${tag}`, gstin: GSTIN, person: '' });
  });

  it('erases one person of a customer with others, and blanks the audit and import rows holding them', async () => {
    const ids = await customer();
    const other = newId();
    const [person] = await asMigrator(
      (m) => m<{ name: string; e164: string }[]>`
        select c.name, p.e164 from contacts c join contact_phones p on p.contact_id = c.id
         where c.id = ${ids.person}`,
    );
    const fileId = newId();
    const job = newId();
    const holding = newId();
    const clean = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into contacts (id, name, created_by) values (${other}, ${`Other person ${tag}`}, ${exec.id})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${ids.account}, ${other}, 'family', ${exec.id})`;
        // An audit row of the customer holding the person's name, and one holding nothing of theirs.
        await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                   aggregate_type, aggregate_id, outcome, input_json, created_at)
          values (${holding}, 1, ${exec.id}, 'user', 'crm.contact.add', 'account', ${ids.account}, 'ok',
                  ${tx.json({ accountId: ids.account, name: person?.name ?? '' })}, now()),
                 (${clean}, 1, ${exec.id}, 'user', 'crm.account.update', 'account', ${ids.account}, 'ok',
                  ${tx.json({ accountId: ids.account, village: 'Kotputli' })}, now())`;
        // An import row that made the customer, with the person's number.
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${fileId}, 1, 'import', 'local', ${`1/import/${fileId}.csv`}, 'leads.csv', 'text/csv', 10,
                  ${'d'.repeat(64)}, 'ready', ${exec.id})`;
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
          values (${job}, 1, 'accounts', ${fileId}, 'csv', '[]'::jsonb, ${exec.id})`;
        await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
          values (${job}, 1, 1, ${tx.json({ phone: person?.e164.slice(3) ?? '' })}, 'committed', 'account',
                  ${ids.account}, ${exec.id})`;
      }),
    );
    const requestId = await inHand({ kind: 'contact', id: ids.person });
    // What nothing shows to be theirs is asked about first (fu-erase-own); here it all stays.
    const { items } = await asPrincipal(exec, (ctx) =>
      listPrivacyItems(ctx, { entityId: 1, requestId }),
    );
    expect(items.map((i) => i.kind)).toEqual(['customer', 'note']);
    for (const item of items) {
      await run(exec, choosePrivacyItem, {
        entityId: 1,
        requestId,
        kind: item.kind,
        recordIds: [item.recordId],
        choice: 'keep',
      });
    }
    const done = await run<{ erasure: { erased: Record<string, number> } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
    );
    // The enquiry was saved in one step with the person: it is theirs, and goes with them.
    expect(done.erasure.erased).toMatchObject({
      people: 1,
      phones: 1,
      customers: 0,
      leads: 1,
      notes: 0,
    });
    const [row] = await asMigrator(
      (m) => m<{ name: string; person: string; other: string; linked: string[] }[]>`
        select a.name, (select name from contacts where id = ${ids.person}) as person,
               (select name from contacts where id = ${other}) as other,
               array(select contact_id::text from account_contacts where account_id = a.id) as linked
          from accounts a where a.id = ${ids.account}`,
    );
    // The customer and its other person stay; the erased person leaves it.
    expect(row).toEqual({
      name: `Erase farm ${tag}`,
      person: '',
      other: `Other person ${tag}`,
      linked: [other],
    });
    const audits = await asMigrator(
      (m) => m<{ id: string; input: Record<string, unknown> }[]>`
        select id, input_json as input from audit_logs where id in (${holding}, ${clean})`,
    );
    const byId = Object.fromEntries(audits.map((a) => [a.id, a.input]));
    expect(JSON.stringify(byId[holding])).not.toContain(person?.name ?? '-');
    expect(byId[clean]).toMatchObject({ village: 'Kotputli' });
    const [imported] = await asMigrator(
      (m) => m<{ raw: unknown }[]>`select raw_json as raw from import_rows where job_id = ${job}`,
    );
    expect(imported?.raw).toEqual({});
  });

  it('erases a customer whose only quote never became an order whole, with the quote’s copies', async () => {
    const ids = await customer();
    const pdf = newId();
    const quote = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${pdf}, 1, 'quote_pdf', 'local', ${`1/quote_pdf/${pdf}.pdf`}, 'Quote.pdf',
                  'application/pdf', 10, ${'f'.repeat(64)}, 'ready', ${exec.id})`;
        await tx`insert into quotes (id, entity_id, quote_no, fy, opportunity_id, account_id, tier_id,
                   price_list_id, scheme, place_of_supply_state, supply_kind, valid_until, state, subtotal,
                   cgst, sgst, igst, tax_total, round_off, grand_total, pdf_file_id, created_by)
          values (${quote}, 1, ${`PV${tag}/Q/${quote.slice(-6)}`}, '2098-99', ${ids.lead}, ${ids.account},
                  ${tierId('dealer')}, ${priceList}, 'none', '08', 'intra', now() + interval '15 days',
                  'sent', 1000, 90, 90, 0, 180, 0, 1180, ${pdf}, ${exec.id})`;
      }),
    );
    const requestId = await inHand({ kind: 'lead', id: ids.lead });
    const done = await run<{
      erasure: { erased: Record<string, number>; kept: { record: string }[] };
    }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    expect(done.erasure.erased).toMatchObject({ customers: 1, files: 1 });
    expect(done.erasure.kept.map((k) => k.record)).toEqual(['consents', 'audit_trail']);
    const [row] = await asMigrator(
      (m) => m<{ name: string; gone: boolean; pending: boolean }[]>`
        select a.name, f.deleted_at is not null as gone, f.bytes_pending as pending
          from accounts a, files f where a.id = ${ids.account} and f.id = ${pdf}`,
    );
    // Deleted, with its bytes due for the worker.
    expect(row).toEqual({ name: '', gone: true, pending: true });
    // The worker is told which files' bytes to delete; the request's record names none.
    const events = await asOutboxPublisher(
      (m) => m<{ payload: { files: { id: string; entityId: number }[] } }[]>`
        select payload_json as payload from outbox_events
         where aggregate_id = ${requestId} and type = 'privacy.files.erased'`,
    );
    expect(events.map((e) => e.payload.files)).toEqual([[{ id: pdf, entityId: 1 }]]);
    const [stored] = await asMigrator(
      (m) => m<{ erasure: string }[]>`
        select erasure_json::text as erasure from privacy_requests where id = ${requestId}`,
    );
    expect(stored?.erasure).not.toContain(pdf);
  });

  it('erases the person’s answers, sizings and WhatsApp files, which their copy holds first', async () => {
    const channel = await whatsappChannel(1);
    const chat = await whatsappCustomer(1);
    const media = await whatsappMediaMessage(channel, chat, { at: new Date(), caption: 'My roof' });
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into lead_qualifications (opportunity_id, entity_id, monthly_bill_rupees,
                   discom_consumer_no, updated_by)
          values (${chat.opportunityId}, 1, 2500, ${`CN-${tag}`}, ${exec.id})`;
        await tx`insert into sizings (id, entity_id, opportunity_id, kind, inputs_json, result_json,
                   in_bounds, engine_version, created_by)
          values (${newId()}, 1, ${chat.opportunityId}, 'rooftop', ${tx.json({ monthlyBill: 2500 })},
                  '{}'::jsonb, true, 'v1', ${exec.id})`;
      }),
    );
    // The copy holds them.
    const access = await run(
      exec,
      logPrivacyRequest,
      log('access', { kind: 'contact', id: chat.contactId }),
    );
    await run(exec, startPrivacyRequest, { entityId: 1, requestId: access.id });
    const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
      entityId: 1,
      requestId: access.id,
    });
    const records = await asPrincipal(workers, ({ tx }) =>
      privacyExportRecords({ tx }, 1, access.id, asked.fileId),
    );
    expect(records?.qualifications).toEqual([
      expect.objectContaining({ consumerNo: `CN-${tag}`, monthlyBill: 2500 }),
    ]);
    expect(records?.sizings).toHaveLength(1);
    expect(records?.media).toEqual([expect.objectContaining({ key: media.key })]);
    expect(JSON.stringify(records?.messages)).toContain('My roof');

    // The erasure clears them, and names the WhatsApp file for the worker.
    const requestId = await inHand({ kind: 'contact', id: chat.contactId });
    const done = await run<{ erasure: { erased: Record<string, number> } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
    );
    expect(done.erasure.erased).toMatchObject({
      qualifications: 1,
      sizings: 1,
      files: 1,
      messages: 1,
    });
    const [row] = await asMigrator(
      (m) => m<
        {
          consumer: string | null;
          bill: string | null;
          inputs: unknown;
          gone: boolean;
          body: string | null;
        }[]
      >`
        select q.discom_consumer_no as consumer, q.monthly_bill_rupees as bill,
               (select inputs_json from sizings where opportunity_id = q.opportunity_id) as inputs,
               (select deleted_at is not null from files where id = ${media.fileId}) as gone,
               (select body_masked from whatsapp_messages where id = ${media.messageId}) as body
          from lead_qualifications q where q.opportunity_id = ${chat.opportunityId}`,
    );
    expect(row).toEqual({ consumer: null, bill: null, inputs: {}, gone: true, body: null });
    const events = await asOutboxPublisher(
      (m) => m<{ payload: { files: { id: string; entityId: number }[] } }[]>`
        select payload_json as payload from outbox_events
         where aggregate_id = ${requestId} and type = 'privacy.files.erased'`,
    );
    expect(events.flatMap((e) => e.payload.files)).toEqual([{ id: media.fileId, entityId: 1 }]);
  });

  it('erases with a lead its customer’s leads in every company, and only the people it alone holds', async () => {
    const ids = await customer();
    const elsewhere = newId();
    const second = newId();
    const shared = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        // The customer is shared with company 2, which has a lead of its own.
        await tx`insert into account_entities (id, account_id, entity_id, created_by)
          values (${newId()}, ${ids.account}, 2, ${exec.id})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
          values (${elsewhere}, 2, ${ids.account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${exec.id})`;
        // The same person typed in again, who is also the person of another customer.
        await tx`insert into accounts (id, type, name, created_by)
          values (${second}, 'farm', ${`Second farm ${tag}`}, ${exec.id})`;
        await tx`insert into contacts (id, name, created_by) values (${shared}, ${`ERASE PERSON ${tag}`}, ${exec.id})`;
        await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
          select ${newId()}, ${shared}, e164, true, ${exec.id} from contact_phones where contact_id = ${ids.person}`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${ids.account}, ${shared}, 'family', ${exec.id}), (${second}, ${shared}, 'owner', ${exec.id})`;
      }),
    );
    const requestId = await inHand({ kind: 'lead', id: ids.lead });
    const done = await run<{ erasure: { erased: Record<string, number> } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
    );
    expect(done.erasure.erased).toMatchObject({ people: 1, customers: 1, leads: 2 });
    const [row] = await asMigrator(
      (m) => m<{ lead: boolean; person: string; shared: string; links: string[] }[]>`
        select (select anonymised_at is not null from opportunities where id = ${elsewhere}) as lead,
               (select name from contacts where id = ${ids.person}) as person,
               (select name from contacts where id = ${shared}) as shared,
               array(select account_id::text from account_contacts where contact_id = ${shared}) as links`,
    );
    expect(row).toEqual({
      lead: true,
      person: '',
      shared: `ERASE PERSON ${tag}`,
      links: [second],
    });
  });

  const join = (kept: string, merged: string) =>
    run(exec, mergeCustomers, { entityId: 1, keptAccountId: kept, mergedAccountId: merged });
  const accountsOf = (ids: string[]) =>
    asMigrator(
      (m) => m<{ name: string; gstin: string | null; anonymised: boolean }[]>`
        select a.name, a.gstin, a.anonymised_at is not null as anonymised
          from accounts a where a.id = any (${ids}::uuid[])
         order by array_position(${ids}::uuid[], a.id)`,
    );
  const GONE = { name: '', gstin: null, anonymised: true };
  const KEPT = { name: `Erase farm ${tag}`, gstin: GSTIN, anonymised: false };

  it('erases with a customer everyone joined into it, one through another, and no one else', async () => {
    const [asks, second, third, other] = [
      await customer(),
      await customer(),
      await customer(),
      await customer(),
    ];
    // Each customer's own trail and the import that made it hold its name.
    const job = newId();
    const fileId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${fileId}, 1, 'import', 'local', ${`1/import/${fileId}.csv`}, 'leads.csv', 'text/csv', 10,
                  ${'d'.repeat(64)}, 'ready', ${exec.id})`;
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
          values (${job}, 1, 'accounts', ${fileId}, 'csv', '[]'::jsonb, ${exec.id})`;
        for (const [n, c] of [second, third, other].entries()) {
          await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
            values (${job}, 1, ${n + 1}, ${tx.json({ name: 'Erase farm' })}, 'committed', 'account', ${c.account},
                    ${exec.id})`;
          await tx`insert into audit_logs (id, entity_id, actor_principal_id, actor_kind, command,
                     aggregate_type, aggregate_id, outcome, input_json)
            values (${newId()}, 1, ${exec.id}, 'user', 'test.erase_joined', 'customer', ${c.account}, 'ok',
                    ${tx.json({ accountId: c.account, name: 'Erase farm' })})`;
        }
      }),
    );
    // One person typed in three times: the case may name any of the customer's leads.
    await onePerson(asks.person, second.person, third.person);
    await join(second.account, third.account);
    await join(asks.account, second.account);
    const requestId = await inHand({ kind: 'lead', id: asks.lead });
    const done = await run<{ erasure: { erased: Record<string, number> } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
    );
    expect(done.erasure.erased).toMatchObject({ customers: 3, people: 3, phones: 3, leads: 3 });
    expect(await accountsOf([asks.account, second.account, third.account, other.account])).toEqual([
      GONE,
      GONE,
      GONE,
      KEPT,
    ]);
    const imported = await asMigrator(
      (m) => m<{ raw: unknown }[]>`
        select raw_json as raw from import_rows where job_id = ${job} order by row_no`,
    );
    expect(imported.map((r) => r.raw)).toEqual([{}, {}, { name: 'Erase farm' }]);
    const trail = await asMigrator(
      (m) => m<{ id: string; named: boolean }[]>`
        select aggregate_id as id, input_json::text like '%Erase farm%' as named from audit_logs
         where command = 'test.erase_joined' and input_json ->> 'accountId' = aggregate_id
           and aggregate_id = any (${[second.account, third.account, other.account]})`,
    );
    expect(Object.fromEntries(trail.map((r) => [r.id, r.named]))).toEqual({
      [second.account]: false,
      [third.account]: false,
      [other.account]: true,
    });
  });

  it('leaves a customer whose join was undone, and no join of an erased customer is undone', async () => {
    const [asks, back, stays] = [await customer(), await customer(), await customer()];
    await onePerson(asks.person, stays.person);
    const undone = await join(asks.account, back.account);
    await run(exec, unmergeCustomers, { entityId: 1, mergeId: undone.id });
    const live = await join(asks.account, stays.account);
    const requestId = await inHand({ kind: 'lead', id: asks.lead });
    await run(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    expect(await accountsOf([asks.account, back.account, stays.account])).toEqual([
      GONE,
      KEPT,
      GONE,
    ]);
    expect(
      await failure(run(exec, unmergeCustomers, { entityId: 1, mergeId: live.id })),
    ).toMatchObject({ code: 'conflict', reason: 'merge_undo_erased' });
  });

  it('keeps the name of a joined customer only for a tax record that was its own', async () => {
    const [asks, claimed, plain] = [await customer(), await customer(), await customer()];
    await onePerson(asks.person, claimed.person, plain.person);
    const claim = newId();
    await asMigrator(
      (
        m,
      ) => m`insert into warranty_claims (id, entity_id, claim_no, account_id, reported_fault, state, created_by)
        values (${claim}, 1, ${`PV${tag}/${claim.slice(-6)}`}, ${claimed.account}, 'No water flow', 'raised', ${exec.id})`,
    );
    await join(asks.account, claimed.account);
    await join(asks.account, plain.account);
    const requestId = await inHand({ kind: 'lead', id: asks.lead });
    const done = await run<{ erasure: { kept: { record: string; count: number }[] } }>(
      exec,
      erasePrivacyRequest,
      { entityId: 1, requestId, confirm: true, seen: await seenNow(requestId, exec) },
    );
    // The claim was the claimed one's, whichever merge moved it since: the law keeps that name and
    // no other. The customer that asked goes on holding the claim, with no name of its own.
    const [asked, ...others] = await accountsOf([asks.account, claimed.account, plain.account]);
    expect(asked).toMatchObject({ name: '', gstin: null });
    expect(others).toEqual([KEPT, GONE]);
    expect(done.erasure.kept.find((k) => k.record === 'customer')?.count).toBe(1);
  });

  it('erases one person of a joined customer with others, with the rows that made the customer joined into it', async () => {
    const [stays, theirs] = [await customer(), await customer()];
    const job = newId();
    const fileId = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
          values (${fileId}, 1, 'import', 'local', ${`1/import/${fileId}.csv`}, 'leads.csv', 'text/csv', 10,
                  ${'d'.repeat(64)}, 'ready', ${exec.id})`;
        await tx`insert into import_jobs (id, entity_id, kind, file_id, format, columns_json, created_by)
          values (${job}, 1, 'accounts', ${fileId}, 'csv', '[]'::jsonb, ${exec.id})`;
        await tx`insert into import_rows (job_id, entity_id, row_no, raw_json, state, created_type, created_id, created_by)
          values (${job}, 1, 1, ${tx.json({ person: `Erase person ${tag}` })}, 'committed', 'account',
                  ${theirs.account}, ${exec.id})`;
      }),
    );
    await join(stays.account, theirs.account);
    const requestId = await inHand({ kind: 'contact', id: theirs.person });
    await run(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    const [imported] = await asMigrator(
      (m) => m<{ raw: unknown }[]>`select raw_json as raw from import_rows where job_id = ${job}`,
    );
    expect(imported?.raw).toEqual({});
    // The customer has another person, so it is kept; the one joined into it had only this one.
    expect(await accountsOf([stays.account, theirs.account])).toEqual([KEPT, GONE]);
  });

  it.each([
    ['erases what it brought once it was shown', true],
    ['takes no one when it brought another person', false],
  ])('waits for a join of the customer it erases, and %s', async (_what, onePersonTwice) => {
    const [asks, late] = [await customer(), await customer()];
    if (onePersonTwice) await onePerson(asks.person, late.person);
    const requestId = await inHand({ kind: 'lead', id: asks.lead });
    let joined!: () => void;
    let release!: () => void;
    const held = new Promise<void>((resolve) => (joined = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const joining = asPrincipal(exec, async (context) => {
      await runCommand(
        mergeCustomers,
        { context, audit, outbox },
        { entityId: 1, keptAccountId: asks.account, mergedAccountId: late.account },
      );
      joined();
      await released;
    });
    await Promise.race([held, joining]);
    const erasing = run(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    erasing.catch(() => undefined);
    const deadline = Date.now() + 10_000;
    await asMigrator(async (m) => {
      for (;;) {
        const [row] = await m<{ n: number }[]>`
          select count(*)::int as n from pg_stat_activity
           where wait_event_type = 'Lock' and query like '%erase_privacy_subject%'`;
        if ((row?.n ?? 0) > 0 || Date.now() > deadline) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    release();
    await joining;
    // The question was asked before it brought anything: nothing goes that it did not show.
    expect((await failure(erasing)).reason).toBe(
      onePersonTwice ? 'privacy_erasure_changed' : 'privacy_lead_several_people',
    );
    expect(await accountsOf([asks.account, late.account])).toEqual([KEPT, KEPT]);
    if (onePersonTwice) {
      await run(exec, erasePrivacyRequest, {
        entityId: 1,
        requestId,
        confirm: true,
        seen: await seenNow(requestId, exec),
      });
    }
    expect(await accountsOf([asks.account, late.account])).toEqual(
      onePersonTwice ? [GONE, GONE] : [KEPT, KEPT],
    );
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
        run(exec, erasePrivacyRequest, {
          entityId: 1,
          requestId: access.id,
          confirm: true,
          seen: null,
        }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_erasure_not_erasure' });
    const waiting = await run(
      exec,
      logPrivacyRequest,
      log('erasure', { kind: 'lead', id: ids.lead }),
    );
    expect(
      await failure(
        run(exec, erasePrivacyRequest, {
          entityId: 1,
          requestId: waiting.id,
          confirm: true,
          seen: null,
        }),
      ),
    ).toMatchObject({ code: 'conflict', reason: 'privacy_request_not_in_progress' });
  });
});

describe('privacy.contact.set', () => {
  /** The form of a company that has named no one. */
  const NOBODY = { name: null, email: null, phone: null };

  it('sets and changes the company’s grievance officer, by the Executive alone', async () => {
    const input = {
      entityId: 3,
      name: 'Grievance officer',
      email: `g-${tag.toLowerCase()}@shakti.test`,
      phone: '98000 00003',
      seen: NOBODY,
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
      seen: { name: input.name, email: input.email, phone: '+919800000003' },
    });
    expect(changed.name).toBe('New officer');
    await asMigrator(
      (m) => m`delete from privacy_contacts where entity_id = 3 and email = ${input.email}`,
    );
  });

  it('writes over no contact that a colleague named since the form was opened', async () => {
    const other = await createTestPrincipal('executive', [3]);
    const of = { entityId: 3, phone: '+919800000003' };
    const contact = (name: string) => ({
      ...of,
      name,
      email: `o-${tag.toLowerCase()}@shakti.test`,
    });
    const asRead = (name: string) => ({ name, email: contact(name).email, phone: of.phone });
    const none = () => asMigrator((m) => m`delete from privacy_contacts where entity_id = 3`);
    await none();
    // The first contact named by two at once: there is no row to wait for, and still they take turns.
    const naming = await heldCommand(other, setPrivacyContact, {
      ...contact('First officer'),
      seen: NOBODY,
    });
    const met = await meets(naming, () =>
      toldOf(
        executeCommand(exec, {}, setPrivacyContact, {
          ...contact('My officer'),
          seen: NOBODY,
        }),
      ),
    );
    expect(met).toMatchObject({ waited: true, other: { now: { name: 'First officer' } } });
    await none();
    const { seen, told, answer } = await expectHeldToPage({
      reader: exec,
      page: async (ctx) => {
        const shown = await getPrivacyContact(ctx, { entityId: 3 });
        return {
          name: shown?.name ?? null,
          email: shown?.email ?? null,
          phone: shown?.phone ?? null,
        };
      },
      first: {
        by: other,
        command: setPrivacyContact,
        input: { ...contact('First officer'), seen: NOBODY },
      },
      second: {
        by: other,
        command: setPrivacyContact,
        input: { ...contact('Second officer'), seen: asRead('First officer') },
      },
      press: (shown) =>
        executeCommand(exec, {}, setPrivacyContact, { ...contact('My officer'), seen: shown }),
      record: () => asMigrator((m) => m`select * from privacy_contacts where entity_id = 3`),
    });
    expect(seen).toEqual({ name: null, email: null, phone: null });
    expect(told).toMatchObject({
      changed: ['name', 'email', 'phone'],
      by: { kind: 'person' },
      now: { name: 'First officer', phone: '+919800000003' },
    });
    expect(answer.name).toBe('My officer');
    await none();
  });
});
