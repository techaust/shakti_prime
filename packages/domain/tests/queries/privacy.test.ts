import { newId, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  findPrivacySubjects,
  getPrivacyContact,
  getPrivacyIncident,
  getPrivacyRequest,
  listPrivacyIncidents,
  listPrivacyRequests,
  publicGrievanceContacts,
} from '../../src/queries/privacy/privacy';

afterAll(closeDb);

/**
 * Admin › Privacy's reads (DP1): a company's cases, open by the day due or all newest first, with
 * their counts and the person as the viewer reads them; a case's page with its copy and erasure;
 * the person finder; the incidents; the grievance contact; each with privacy.read for the company
 * and refused to anyone else and outside the request's companies. Company 3 is this file's own,
 * so its counts are exact.
 */

const ENTITY = 3;
const tag = newId().slice(-8).toUpperCase();
/** Eight digits of this run's own, for a phone no other run holds. */
const DIGITS = String(Date.now()).slice(-8);
const account = newId();
const contact = newId();
const employee = newId();
const overdue = newId();
const inHand = newId();
const answered = newId();
const incidentOld = newId();
const incidentNew = newId();
const exportFile = newId();
let exec: Principal;
let gm: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  gm = await createTestPrincipal('general_manager', [ENTITY]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // Company 3's cases and incidents are this file's alone.
      await tx`alter table privacy_requests disable trigger privacy_requests_guard`;
      await tx`delete from privacy_requests where entity_id = ${ENTITY}`;
      await tx`alter table privacy_requests enable trigger privacy_requests_guard`;
      await tx`delete from privacy_incidents where entity_id = ${ENTITY}`;
      await tx`insert into accounts (id, type, name, created_by)
        values (${account}, 'farm', ${`Finder farm ${tag}`}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, created_by)
        values (${newId()}, ${account}, ${ENTITY}, ${exec.id})`;
      await tx`insert into contacts (id, name, created_by)
        values (${contact}, ${`Finder person ${tag}`}, ${exec.id})`;
      await tx`insert into account_contacts (account_id, contact_id, role, created_by)
        values (${account}, ${contact}, 'owner', ${exec.id})`;
      await tx`insert into contact_phones (id, contact_id, e164, is_primary, created_by)
        values (${newId()}, ${contact}, ${`+9195${DIGITS}`}, true, ${exec.id})`;
      await tx`insert into employees (id, entity_id, name, joined_on, created_by)
        values (${employee}, ${ENTITY}, ${`Finder staff ${tag}`}, '2025-04-01', ${exec.id})`;
      await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
        values (${exportFile}, ${ENTITY}, 'privacy_export', 'local', ${`${String(ENTITY)}/privacy_export/${exportFile}.zip`},
                'Records.zip', 'application/zip', 10, ${'d'.repeat(64)}, 'ready', ${exec.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, created_by)
        values (${overdue}, ${ENTITY}, 'grievance', 'contact', ${contact}, 'Too many calls',
                '2020-01-01', '2020-01-31', 'received', ${exec.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, employee_id, details,
                 received_on, due_on, state, handled_by, export_requested_at, export_requested_file_id,
                 export_file_id, export_expires_at, export_counts, created_by)
        values (${inHand}, ${ENTITY}, 'access', 'employee', ${employee}, 'Copy of my staff record',
                '2099-01-01', '2099-01-31', 'in_progress', ${exec.id}, now(), ${exportFile},
                ${exportFile}, now() + interval '7 days', '{"employee":1,"leave":2}'::jsonb, ${exec.id})`;
      await tx`insert into privacy_requests (id, entity_id, kind, subject_kind, contact_id, details,
                 received_on, due_on, state, handled_by, answer, closed_at, created_by)
        values (${answered}, ${ENTITY}, 'consent_withdrawal', 'contact', ${contact}, 'No more calls',
                '2020-02-01', '2020-03-02', 'answered', ${exec.id}, 'Calls stopped', now(), ${exec.id})`;
      await tx`insert into privacy_incidents (id, entity_id, detected_at, nature, records_affected,
                 board_due_at, people_due_at, steps_json, created_by)
        values (${incidentOld}, ${ENTITY}, '2025-01-01T00:00:00Z', 'An old incident', 2,
                '2025-01-04T00:00:00Z', '2025-01-04T00:00:00Z',
                ${JSON.stringify([{ at: '2025-01-01T01:00:00Z', by: exec.id, note: 'Locked the sheet' }])}::jsonb,
                ${exec.id}),
               (${incidentNew}, ${ENTITY}, '2025-06-01T00:00:00Z', 'A new incident', 5,
                '2025-06-04T00:00:00Z', '2025-06-04T00:00:00Z', '[]'::jsonb, ${exec.id})`;
    }),
  );
});

const read = <T>(
  who: Principal,
  q: (ctx: Parameters<typeof listPrivacyRequests>[0]) => Promise<T>,
) => asPrincipal(who, (ctx) => q(ctx));

async function code(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
  } catch (e) {
    return (e as { code?: string }).code;
  }
  return 'none';
}

describe('listPrivacyRequests', () => {
  it('shows the open cases due first, with the person and whether each is overdue', async () => {
    const page = await read(gm, (ctx) => listPrivacyRequests(ctx, { entityId: ENTITY }));
    expect(page.items.map((r) => r.id)).toEqual([overdue, inHand]);
    expect(page.counts).toEqual({ open: 2, all: 3 });
    expect(page.items[0]).toMatchObject({
      overdue: true,
      subject: { kind: 'contact', name: `Finder person ${tag}`, accountId: account },
    });
    expect(page.items[1]).toMatchObject({ overdue: false, subject: { kind: 'employee' } });
  });

  it('shows every case, the latest received first, a page at a time', async () => {
    const first = await read(exec, (ctx) =>
      listPrivacyRequests(ctx, { entityId: ENTITY, view: 'all', limit: 2 }),
    );
    expect(first.items.map((r) => r.id)).toEqual([inHand, answered]);
    const next = await read(exec, (ctx) =>
      listPrivacyRequests(ctx, {
        entityId: ENTITY,
        view: 'all',
        limit: 2,
        cursor: first.nextCursor ?? '',
      }),
    );
    expect(next.items.map((r) => r.id)).toEqual([overdue]);
    expect(next.nextCursor).toBeNull();
  });

  it('is refused without privacy.read, and outside the request’s companies', async () => {
    expect(
      await code(
        read(principalFor('tele_caller_lc', [ENTITY]), (ctx) =>
          listPrivacyRequests(ctx, { entityId: ENTITY }),
        ),
      ),
    ).toBe('forbidden');
    expect(
      await code(
        read(principalFor('executive', [1]), (ctx) =>
          listPrivacyRequests(ctx, { entityId: ENTITY }),
        ),
      ),
    ).toBe('forbidden');
  });
});

describe('getPrivacyRequest', () => {
  it('shows a case with its copy, ready until it expires', async () => {
    const one = await read(gm, (ctx) =>
      getPrivacyRequest(ctx, { entityId: ENTITY, requestId: inHand }),
    );
    expect(one).toMatchObject({
      kind: 'access',
      state: 'in_progress',
      details: 'Copy of my staff record',
      export: { fileId: exportFile, expired: false, counts: { employee: 1, leave: 2 } },
      erasure: null,
    });
    expect(one.handledBy).not.toBeNull();
  });

  it('answers not found for a case of another company', async () => {
    expect(
      await code(
        read(gm, (ctx) => getPrivacyRequest(ctx, { entityId: ENTITY, requestId: newId() })),
      ),
    ).toBe('not_found');
  });
});

describe('findPrivacySubjects', () => {
  it('finds a customer’s person by name or a phone’s last digits, a lead and someone on the staff', async () => {
    const byName = await read(exec, (ctx) =>
      findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'contact', q: `person ${tag}` }),
    );
    expect(byName.items).toEqual([
      expect.objectContaining({ id: contact, customer: `Finder farm ${tag}` }),
    ]);
    const phone = byName.items[0]?.phoneLast4 ?? '';
    const byPhone = await read(exec, (ctx) =>
      findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'contact', q: `95${DIGITS}` }),
    );
    expect(byPhone.items.map((m) => m.id)).toContain(contact);
    expect(phone).toHaveLength(4);
    const staff = await read(exec, (ctx) =>
      findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'employee', q: `staff ${tag}` }),
    );
    expect(staff.items.map((m) => m.id)).toEqual([employee]);
    const nobody = await read(exec, (ctx) =>
      findPrivacySubjects(ctx, { entityId: ENTITY, kind: 'lead', q: `farm ${tag}` }),
    );
    expect(nobody.items).toEqual([]);
  });

  it('finds no one of another company', async () => {
    const other = await read(principalFor('executive', [1]), (ctx) =>
      findPrivacySubjects(ctx, { entityId: 1, kind: 'contact', q: `person ${tag}` }),
    );
    expect(other.items).toEqual([]);
  });
});

describe('the incidents', () => {
  it('lists the latest found first, with each step and who took it', async () => {
    const page = await read(gm, (ctx) => listPrivacyIncidents(ctx, { entityId: ENTITY }));
    expect(page.items.map((i) => i.id)).toEqual([incidentNew, incidentOld]);
    const old = await read(gm, (ctx) =>
      getPrivacyIncident(ctx, { entityId: ENTITY, incidentId: incidentOld }),
    );
    expect(old.steps.map((s) => [s.at, s.note])).toEqual([
      ['2025-01-01T01:00:00.000Z', 'Locked the sheet'],
    ]);
    expect(old.steps[0]?.by).toBe('test executive');
    expect(old.boardLate).toBe(true);
    expect(
      await code(
        read(principalFor('accounts', [ENTITY]), (ctx) =>
          listPrivacyIncidents(ctx, { entityId: ENTITY }),
        ),
      ),
    ).toBe('forbidden');
  });
});

describe('the grievance contact', () => {
  it('is null until set, and the public notice reads every set one', async () => {
    await asMigrator((m) => m`delete from privacy_contacts where entity_id = ${ENTITY}`);
    expect(await read(gm, (ctx) => getPrivacyContact(ctx, { entityId: ENTITY }))).toBeNull();
    await asMigrator(
      (m) => m`insert into privacy_contacts (entity_id, name, email, phone, created_by)
        values (${ENTITY}, 'Officer of three', 'officer3@shakti.test', '+919800000033', ${exec.id})`,
    );
    expect(await read(gm, (ctx) => getPrivacyContact(ctx, { entityId: ENTITY }))).toMatchObject({
      name: 'Officer of three',
    });
    const published = await asPrincipal(principalFor('system:workers', []), (ctx) =>
      publicGrievanceContacts(ctx),
    );
    expect(published).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          entityId: ENTITY,
          name: 'Officer of three',
          email: 'officer3@shakti.test',
        }),
      ]),
    );
    await asMigrator((m) => m`delete from privacy_contacts where entity_id = ${ENTITY}`);
  });
});
