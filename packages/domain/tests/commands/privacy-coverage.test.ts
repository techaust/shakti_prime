import {
  newId,
  type Principal,
  PRIVACY_COVERAGE,
  PRIVACY_FILE_COVERAGE,
  PRIVACY_OWN_RULES,
  type PrivacyExportSection,
  type PrivacySideCoverage,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  PIPELINE_SEED,
  type PrivacyFixtureRows,
  type PrivacySubjectsFixture,
  privacyRowKey,
  seedCustomerPair,
  seedPrivacySharedCustomer,
  seedPrivacySubjects,
  stageId,
  withoutIds,
} from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { mergeCustomers } from '../../src/commands/crm/merges';
import { privacyExportRecords, recordPrivacyExport } from '../../src/commands/privacy/export';
import {
  choosePrivacyItem,
  erasePrivacyRequest,
  exportPrivacyRequest,
  logPrivacyRequest,
  startPrivacyRequest,
} from '../../src/commands/privacy/requests';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { PRIVACY_EXPORT_COLUMNS } from '../../src/privacy/export';
import { listPrivacyItems } from '../../src/queries/privacy/items';
import { seenNow, onePerson } from './erasure-support';

afterAll(closeDb);

/**
 * Tables the register keeps under a record that the answer counts by another table's rows: the
 * customer by its record, a delivery's challan and e-way bill with it, a subsidy application's
 * gates, history and packs with it, an identity paper with its document, a payment received
 * through its milestone (assumption 7), what was settled of it with it, and a quote's versions with
 * the quote.
 */
const NOT_COUNTED = new Set<string>([
  'account_contacts',
  'account_entities',
  'delivery_challans',
  'eway_bills',
  'subsidy_gates',
  'subsidy_gate_events',
  'discom_packs',
  'identity_documents',
  'payments',
  'order_money_settlements',
  'order_goods_credited',
  'quote_versions',
]);

/**
 * DP1b's proof (docs/runs/phase7/dp1b-privacy-coverage.md, point 2): every entry of the privacy
 * register, on the coverage fixture's rows. A lead's erasure empties every `erased` entry, keeps
 * every `kept` entry unchanged and names it with its reason, and leaves each `ownRule` entry to
 * its rule; a staff member's erasure keeps everything and names it; each copy holds only the
 * person's own rows, with only the listed columns, and nothing of the controls.
 */

let fx: PrivacySubjectsFixture;
let exec: Principal;
let workers: Principal;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  workers = await createTestPrincipal('system:workers', [1]);
  fx = await seedPrivacySubjects();
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

async function inHand(kind: string, subject: { kind: string; id: string }): Promise<string> {
  const made = await run<{ id: string }>(exec, logPrivacyRequest, {
    entityId: 1,
    kind,
    subject,
    receivedOn: '2026-11-25',
    details: 'Asked by letter',
  });
  await run(exec, startPrivacyRequest, { entityId: 1, requestId: made.id });
  return made.id;
}

type Rows = Map<string, Map<string, Record<string, unknown>>>;

/** Each table's rows of the fixture, by key, as JSON. */
async function snapshot(tables: Record<string, PrivacyFixtureRows>): Promise<Rows> {
  const out: Rows = new Map();
  await asMigrator(async (m) => {
    for (const [name, rows] of Object.entries(tables)) {
      const table = name.startsWith('files:') ? 'files' : name;
      const keys = [...rows.subject, ...rows.control];
      const found = await m.unsafe<{ k: string; row: Record<string, unknown> }[]>(
        `select ${rows.key} as k, to_jsonb(x) as row from public.${table} x
          where ${rows.key} = any ($1::text[])`,
        [keys],
      );
      out.set(name, new Map(found.map((r) => [r.k, r.row])));
    }
  });
  return out;
}

/** A value an erasure leaves: nothing, an empty string, or an empty object or list. */
function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined || value === '') return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === 'object') return Object.keys(value).length === 0;
  return false;
}

interface Answer {
  erased: Record<string, number>;
  kept: { record: string; count: number; reason: string }[];
}

/**
 * A kept row without what an erasure writes on a customer it keeps: the mark that no merge touches
 * it again, and who wrote it when.
 */
function unmarked(name: string, row: Record<string, unknown> | undefined) {
  if (name !== 'accounts' || row === undefined) return row;
  const left = { ...row };
  for (const key of ['erasure_reached_at', 'updated_at', 'updated_by'])
    Reflect.deleteProperty(left, key);
  return left;
}

/**
 * The problems of one side of one entry, on the fixture's rows before and after the erasure:
 * an empty list when the entry is proved.
 */
function check(
  name: string,
  side: PrivacySideCoverage,
  rows: PrivacyFixtureRows | undefined,
  before: Rows,
  after: Rows,
  answer: Answer,
  marker: string,
): string[] {
  const problems: string[] = [];
  if (rows === undefined || rows.subject.length === 0) {
    return [`${name}: the fixture made no row (add one to seedPrivacySubjects)`];
  }
  const was = before.get(name) ?? new Map<string, Record<string, unknown>>();
  const now = after.get(name) ?? new Map<string, Record<string, unknown>>();
  for (const key of rows.control) {
    if (JSON.stringify(was.get(key)) !== JSON.stringify(now.get(key))) {
      problems.push(`${name}: the control's row ${key} changed`);
    }
  }
  for (const key of rows.subject) {
    const old = was.get(key);
    const row = now.get(key);
    if (old === undefined) {
      problems.push(`${name}: the fixture's row ${key} was not found`);
      continue;
    }
    switch (side.fate) {
      case 'erased':
        if (side.erase === 'rows') {
          if (row !== undefined) problems.push(`${name}: row ${key} was not erased`);
        } else {
          for (const column of side.erase) {
            const [col = column, jsonKey] = column.split('.');
            const value = row?.[col];
            const left =
              jsonKey === undefined
                ? !isEmpty(value)
                : typeof value === 'object' && value !== null && jsonKey in value;
            if (row !== undefined && left) problems.push(`${name}.${column}: not emptied`);
          }
        }
        if (side.record !== null && (answer.erased[side.record] ?? 0) < 1) {
          problems.push(`${name}: the answer counts no ${side.record} erased`);
        }
        break;
      case 'anonymised':
        if (row === undefined) problems.push(`${name}: row ${key} was deleted, not anonymised`);
        for (const column of side.columns) {
          if (JSON.stringify(row?.[column] ?? null).includes(marker)) {
            problems.push(`${name}.${column}: still holds the person's details`);
          }
        }
        break;
      case 'kept':
        if (JSON.stringify(unmarked(name, old)) !== JSON.stringify(unmarked(name, row))) {
          problems.push(`${name}: kept row ${key} changed`);
        }
        if (name === 'accounts' && row?.erasure_reached_at == null) {
          problems.push(`${name}: kept row ${key} does not say an erasure reached it`);
        }
        if (
          !answer.kept.some(
            (k) =>
              k.record === side.record &&
              (k.reason === side.reason || k.reason === side.withoutScheme),
          )
        ) {
          problems.push(`${name}: the answer names no ${side.record} kept for ${side.reason}`);
        }
        break;
      case 'ownRule': {
        const rule = PRIVACY_OWN_RULES[side.rule];
        if ('trigger' in rule) {
          if (row !== undefined) problems.push(`${name}: ${side.rule} did not remove row ${key}`);
        } else if (JSON.stringify(old) !== JSON.stringify(row)) {
          problems.push(`${name}: row ${key} changed before its own rule (${side.rule})`);
        }
        break;
      }
      case 'byPurpose':
        break;
    }
  }
  return problems;
}

/**
 * Each kept line's count against the fixture's rows (review 7): the rows of the tables the
 * register keeps under that record, as the answer counts them.
 */
function keptCountProblems(
  tables: Record<string, PrivacyFixtureRows>,
  answer: Answer,
  extra: Readonly<Record<string, number>>,
): string[] {
  const expected = new Map<string, number>();
  for (const entry of PRIVACY_COVERAGE) {
    const side = entry.customer;
    if (side?.fate !== 'kept' || NOT_COUNTED.has(entry.table)) continue;
    const n = tables[entry.table]?.subject.length ?? 0;
    expected.set(side.record, (expected.get(side.record) ?? 0) + n);
  }
  const problems: string[] = [];
  for (const [record, n] of expected) {
    const counted = answer.kept
      .filter((k) => k.record === record)
      .reduce((sum, k) => sum + k.count, 0);
    if (counted !== n + (extra[record] ?? 0)) {
      problems.push(
        `${record}: the answer counts ${String(counted)}, the fixture holds ${String(n)}`,
      );
    }
  }
  return problems;
}

/** The files each entry's fate covers, by purpose, checked as rows of `files:<purpose>`. */
function checkFiles(
  sideOf: 'customer' | 'staff',
  tables: Record<string, PrivacyFixtureRows>,
  before: Rows,
  after: Rows,
  answer: Answer,
  marker: string,
  erasedFiles: Set<string>,
): string[] {
  const problems: string[] = [];
  for (const entry of PRIVACY_FILE_COVERAGE) {
    const side = entry[sideOf];
    if (side === undefined || side.fate === 'ownRule') continue;
    const name = `files:${entry.purpose}`;
    const rows = tables[name];
    if (side.fate === 'erased') {
      for (const key of rows?.subject ?? []) {
        const row = after.get(name)?.get(key);
        if (row?.deleted_at === null || row?.bytes_pending !== true) {
          problems.push(`${name}: file ${key} was not marked deleted with its bytes due`);
        }
        if (!erasedFiles.has(key))
          problems.push(`${name}: file ${key} was not given to the worker`);
      }
      if ((rows?.subject.length ?? 0) === 0) problems.push(`${name}: the fixture made no file`);
      for (const key of rows?.control ?? []) {
        if (
          JSON.stringify(before.get(name)?.get(key)) !== JSON.stringify(after.get(name)?.get(key))
        ) {
          problems.push(`${name}: the control's file ${key} changed`);
        }
      }
      continue;
    }
    problems.push(...check(name, side, rows, before, after, answer, marker));
  }
  return problems;
}

async function erasedFilesOf(requestId: string): Promise<{ id: string; entityId: number }[]> {
  const events = await asMigrator(
    (m) => m<{ payload: { files: { id: string; entityId: number }[] } }[]>`
      select payload_json as payload from outbox_events
       where aggregate_id = ${requestId} and type = 'privacy.files.erased'`,
  );
  return events.flatMap((e) => e.payload.files);
}

/** An access case's copy, as the worker reads it. */
async function copyOf(subject: {
  kind: string;
  id: string;
}): Promise<Record<string, Record<string, unknown>[]>> {
  const requestId = await inHand('access', subject);
  const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
    entityId: 1,
    requestId,
  });
  const records = await asPrincipal(workers, ({ tx }) =>
    privacyExportRecords({ tx }, 1, requestId, asked.fileId),
  );
  // Whether something was left out is no part of the copy: the note in it says so.
  const { leftOut, ...parts } = records ?? {};
  expect(['boolean', 'undefined']).toContain(typeof leftOut);
  return parts;
}

/** The parts the register lists for a side. */
function partsOf(sideOf: 'customer' | 'staff'): Set<PrivacyExportSection> {
  return new Set(
    [...PRIVACY_COVERAGE, ...PRIVACY_FILE_COVERAGE].flatMap((e) => {
      const side = e[sideOf];
      return side !== undefined && 'part' in side.copy ? [side.copy.part] : [];
    }),
  );
}

/** The rows of a part hold only the columns the copy lists for it (and the media's file). */
function unlisted(copy: Record<string, Record<string, unknown>[]>): string[] {
  const out: string[] = [];
  for (const [part, rows] of Object.entries(copy)) {
    const columns = Object.hasOwn(PRIVACY_EXPORT_COLUMNS, part)
      ? PRIVACY_EXPORT_COLUMNS[part as PrivacyExportSection]
      : [];
    const listed = new Set(columns.map(([c]) => c));
    if (part === 'media') listed.add('key').add('contentType');
    for (const row of rows) {
      for (const column of Object.keys(row)) {
        if (!listed.has(column)) out.push(`${part}.${column}`);
      }
    }
  }
  return [...new Set(out)];
}

describe('the copy of a customer’s person', () => {
  it('lists every customer-side part, with only the listed columns, and nothing of another person', async () => {
    const copy = await copyOf({ kind: 'contact', id: fx.customer.contactId });
    const missing = [...partsOf('customer')].filter((p) => (copy[p]?.length ?? 0) === 0);
    expect(missing, 'parts with no row of the fixture').toEqual([]);
    expect(unlisted(copy)).toEqual([]);
    const text = JSON.stringify(copy);
    expect(text).not.toContain(fx.controlCustomer.marker);
    // Company 2's paper about the same customer is not in company 1's copy.
    const filed = (copy.documents ?? []).filter((r) => r.entry === 'paper_filed');
    expect(filed.map((r) => r.kind)).toEqual(['identity_proof']);
    // An Aadhaar card and a PAN by their last four digits (review 5); never the bank detail, and
    // no cost, margin, rate or bank detail anywhere.
    expect(
      (copy.documents ?? [])
        .filter((r) => r.entry === 'identity_paper')
        .map((r) => [r.kind, r.lastFour]),
    ).toEqual([
      ['aadhaar', '4321'],
      ['PAN', '5678'],
    ]);
    // In the papers nowhere at all, their times apart: a fraction of a second may hold any digits.
    const papers = (copy.documents ?? []).map((r) => ({ ...r, at: null }));
    expect(withoutIds(JSON.stringify(papers))).not.toContain('9012');
    // Elsewhere by itself, masked or not: a time, a phone number or an address may hold them by chance.
    expect(withoutIds(text)).not.toMatch(/(?<![0-9a-f.])9012(?![0-9a-f])/);
    expect(text).not.toMatch(/"(rate|cost|margin|unitRate|bank|policyLimit|amountCost)"/);
    expect(copy.payments?.map((r) => Object.keys(r).sort().join(','))).toEqual(
      expect.arrayContaining(['amount,order,paidOn,source', 'amount,order,remindedOn']),
    );
  });

  it('gives a lead of a customer with one person its signer and identity papers', async () => {
    const copy = await copyOf({ kind: 'lead', id: fx.customer.leadId });
    expect(copy.signatures).toHaveLength(1);
    expect((copy.documents ?? []).filter((r) => r.entry === 'identity_paper')).toHaveLength(2);
  });

  it('records each part’s rows in its audit row, the phones part too', async () => {
    const requestId = await inHand('access', { kind: 'contact', id: fx.customer.contactId });
    const asked = await run<{ fileId: string }>(exec, exportPrivacyRequest, {
      entityId: 1,
      requestId,
    });
    await run(workers, recordPrivacyExport, {
      entityId: 1,
      requestId,
      fileId: asked.fileId,
      bucket: 'local',
      key: `1/privacy_export/${asked.fileId}.zip`,
      name: 'Records.zip',
      size: 120,
      sha256: 'c'.repeat(64),
      counts: { people: 1, phones: 1 },
    });
    const [row] = await asMigrator(
      (m) => m<{ input: { partRows: { part: string; rows: number }[] } }[]>`
        select input_json as input from audit_logs
         where aggregate_id = ${requestId} and command = 'privacy.export.record'`,
    );
    expect(row?.input.partRows).toEqual([
      { part: 'people', rows: 1 },
      { part: 'phones', rows: 1 },
    ]);
  });
});

describe('the copy of someone on the staff', () => {
  it('lists every staff part with their own rows only, never a selfie, a receipt or another’s pay', async () => {
    const copy = await copyOf({ kind: 'employee', id: fx.employee.employeeId });
    const missing = [...partsOf('staff')].filter((p) => (copy[p]?.length ?? 0) === 0);
    expect(missing).toEqual([]);
    expect(unlisted(copy)).toEqual([]);
    const text = JSON.stringify(copy);
    expect(text).not.toContain(fx.controlEmployee.marker);
    // Their leave says it was cancelled, when and why, and the last day it was approved to.
    expect(copy.leave).toEqual([
      expect.objectContaining({
        state: 'cancelled',
        approvedToDate: '2098-02-03',
        cancelledAt: expect.any(String) as string,
        cancelReason: 'privacy leave cancelled',
      }),
    ]);
    expect(text).not.toContain('privacy reviewer note');
    expect(copy.incentives).toHaveLength(1);
    expect(text).not.toMatch(/selfie|receipt|policy_limit|"rate"/i);
  });
});

describe('the erasure of a customer’s lead', () => {
  it('erases, keeps or leaves to its own rule every customer-side entry, as the register says', async () => {
    const before = await snapshot(fx.customerRows);
    const otherCompany = await asMigrator(
      (m) =>
        m`select to_jsonb(d) as row from documents d where d.id = ${fx.customer.otherCompanyDocumentId}`,
    );
    const requestId = await inHand('erasure', { kind: 'lead', id: fx.customer.leadId });
    const done = await run<{ erasure: Answer }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    const after = await snapshot(fx.customerRows);
    const erasedFiles = new Set((await erasedFilesOf(requestId)).map((f) => f.id));
    const problems: string[] = [];
    for (const entry of PRIVACY_COVERAGE) {
      if (entry.customer === undefined || entry.customer.fate === 'byPurpose') continue;
      problems.push(
        ...check(
          entry.table,
          entry.customer,
          fx.customerRows[entry.table],
          before,
          after,
          done.erasure,
          fx.customer.marker,
        ),
      );
    }
    problems.push(
      ...checkFiles(
        'customer',
        fx.customerRows,
        before,
        after,
        done.erasure,
        fx.customer.marker,
        erasedFiles,
      ),
    );
    expect(problems).toEqual([]);
    // Beyond the subject's own rows the answer counts company 2's paper of the customer (counts
    // span the companies, as DP1's do), the staff fixture's visits on the project, and the cases
    // this file logged about the person before this one.
    const [cases] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from privacy_requests
         where (contact_id = ${fx.customer.contactId} or opportunity_id = ${fx.customer.leadId})
           and id <> ${requestId}`,
    );
    const staffVisits =
      (fx.staffRows.schedule_slots?.subject.length ?? 0) +
      (fx.staffRows.schedule_slots?.control.length ?? 0);
    expect(
      keptCountProblems(fx.customerRows, done.erasure, {
        documents: 1,
        visits: staffVisits,
        privacy_requests: (cases?.n ?? 0) - (fx.customerRows.privacy_requests?.subject.length ?? 0),
      }),
    ).toEqual([]);

    // The fixture's project is under no subsidy scheme: its records are kept with the project,
    // and only the subsidy application for the scheme (review 6).
    const reasonOf = (record: string) =>
      done.erasure.kept.filter((k) => k.record === record).map((k) => k.reason);
    expect(reasonOf('surveys')).toEqual(['tax_records']);
    expect(reasonOf('site_photos')).toEqual(['tax_records']);
    expect(reasonOf('documents')).toEqual(['tax_records']);
    expect(reasonOf('subsidy')).toEqual(['government_records']);

    // The masked copy of the paper sent and never filed is erased with its intake, in its company.
    const [copyFile] = await asMigrator(
      (m) => m<{ deleted: boolean; pending: boolean }[]>`
        select deleted_at is not null as deleted, bytes_pending as pending from files
         where id = ${fx.customer.intakeCopyFileId}`,
    );
    expect(copyFile).toEqual({ deleted: true, pending: true });
    expect(erasedFiles.has(fx.customer.intakeCopyFileId)).toBe(true);
    // Company 2's paper of the kept customer is untouched.
    expect(
      await asMigrator(
        (m) =>
          m`select to_jsonb(d) as row from documents d where d.id = ${fx.customer.otherCompanyDocumentId}`,
      ),
    ).toEqual(otherCompany);
    // The answer names what was erased by kind, and what was kept with why, the trail last.
    expect(done.erasure.erased).toMatchObject({ intakes: 1, visit_offers: 1, notices: 1 });
    expect(done.erasure.kept.at(-1)).toEqual({
      record: 'audit_trail',
      count: 1,
      reason: 'audit_trail',
    });
  });
});

describe('the erasure of someone on the staff', () => {
  it('erases nothing, and names every kept staff record with its count', async () => {
    const before = await snapshot(fx.staffRows);
    const requestId = await inHand('erasure', { kind: 'employee', id: fx.employee.employeeId });
    const done = await run<{ erasure: Answer }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    const after = await snapshot(fx.staffRows);
    expect(done.erasure.erased).toEqual({});
    const problems: string[] = [];
    for (const entry of PRIVACY_COVERAGE) {
      if (entry.staff === undefined || entry.staff.fate === 'byPurpose') continue;
      problems.push(
        ...check(
          entry.table,
          entry.staff,
          fx.staffRows[entry.table],
          before,
          after,
          done.erasure,
          fx.employee.marker,
        ),
      );
    }
    problems.push(
      ...checkFiles(
        'staff',
        fx.staffRows,
        before,
        after,
        done.erasure,
        fx.employee.marker,
        new Set(),
      ),
    );
    expect(problems).toEqual([]);
    // Their other requests: the fixture's earlier one and the copy asked above.
    const [others] = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from privacy_requests
         where employee_id = ${fx.employee.employeeId} and id <> ${requestId}`,
    );
    expect(done.erasure.kept).toEqual([
      { record: 'staff_record', count: 1, reason: 'staff_records' },
      { record: 'leave', count: 1, reason: 'staff_records' },
      { record: 'attendance', count: 3, reason: 'staff_records' },
      { record: 'expenses', count: 1, reason: 'pay_records' },
      { record: 'incentives', count: 1, reason: 'pay_records' },
      { record: 'privacy_requests', count: others?.n, reason: 'audit_trail' },
    ]);
    expect(others?.n).toBeGreaterThanOrEqual(1);
  });
});

describe('one person of a customer with others', () => {
  it('copies none of the other person’s papers, visit times, signatures or identity papers, and erases none of their records', async () => {
    const shared = await seedPrivacySharedCustomer();
    const copy = await copyOf({ kind: 'contact', id: shared.customer.contactId });
    const text = JSON.stringify(copy);
    // Their own paper sent and visit times offered, never the other person's.
    expect(copy.documents?.filter((r) => r.entry === 'paper_sent').map((r) => r.kind)).toEqual([
      'electricity_bill',
    ]);
    expect(copy.visits?.filter((r) => r.entry === 'offered')).toHaveLength(1);
    expect(text).not.toContain('property_papers');
    expect(text).not.toContain(`${shared.customer.marker} second`);
    // The customer's records belong to both people: not in one person's copy.
    for (const part of ['documents', 'site_photos', 'signatures', 'surveys', 'subsidy'] as const) {
      expect(
        (copy[part] ?? []).filter((r) => r.entry !== 'paper_sent'),
        part,
      ).toEqual([]);
    }

    // The lead's copy names no signer and no identity paper, either of which may be the other
    // person's (review 3).
    const leadCopy = await copyOf({ kind: 'lead', id: shared.customer.leadId });
    expect(leadCopy.signatures ?? []).toEqual([]);
    expect((leadCopy.documents ?? []).filter((r) => r.entry === 'identity_paper')).toEqual([]);
    expect(leadCopy.projects).toHaveLength(1);

    const tables: Record<string, PrivacyFixtureRows> = Object.fromEntries(
      Object.entries(shared.second.rows).map(([t, keys]) => [
        t,
        {
          key: t.startsWith('files:') ? 'x.id::text' : privacyRowKey(t),
          subject: keys,
          control: [],
        },
      ]),
    );
    const before = await snapshot(tables);
    const requestId = await inHand('erasure', { kind: 'contact', id: shared.customer.contactId });
    // What nothing shows to be either's is asked about, and kept here (fu-erase-own).
    const { items } = await asPrincipal(exec, (ctx) =>
      listPrivacyItems(ctx, { entityId: 1, requestId }),
    );
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      await run(exec, choosePrivacyItem, {
        entityId: 1,
        requestId,
        kind: item.kind,
        recordIds: [item.recordId],
        choice: 'keep',
      });
    }
    await run(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    expect(await snapshot(tables)).toEqual(before);
  });
});

describe('a customer erased whole', () => {
  it('leaves no paper or notice of theirs, and their files lose their bytes in each file’s company', async () => {
    const owner = exec.id;
    const ids = { account: newId(), contact: newId(), lead: newId() };
    const docs = [newId(), newId()];
    // Two filed papers' files (company 1 and company 2), the identity paper's masked copy, and an
    // upload for the customer never filed (review 1).
    const files = [newId(), newId(), newId(), newId()];
    const notice = newId();
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`insert into accounts (id, type, name, created_by)
          values (${ids.account}, 'farm', 'Privacy whole farm', ${owner})`;
        for (const entityId of [1, 2]) {
          await tx`insert into account_entities (id, account_id, entity_id, created_by)
            values (${newId()}, ${ids.account}, ${entityId}, ${owner})`;
        }
        await tx`insert into contacts (id, name, created_by) values (${ids.contact}, 'Privacy whole person', ${owner})`;
        await tx`insert into account_contacts (account_id, contact_id, role, created_by)
          values (${ids.account}, ${ids.contact}, 'owner', ${owner})`;
        await tx`insert into opportunities (id, entity_id, account_id, pipeline_id, stage_id, created_by)
          values (${ids.lead}, 1, ${ids.account}, ${PIPELINE_SEED[0]?.id ?? ''}, ${stageId(1, 1)}, ${owner})`;
        for (const [i, f] of files.entries()) {
          const entityId = i === 2 ? 2 : 1;
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256,
                                      status, created_by, account_id)
            values (${f}, ${entityId}, 'customer_document', 'memory', ${`${String(entityId)}/customer_document/${f}`},
                    'paper', 'image/jpeg', 10, ${'d'.repeat(64)}, 'ready', ${owner}, ${ids.account})`;
        }
        await tx`insert into documents (id, entity_id, account_id, requirement_key, kind, file_id, sensitive,
                                        filed_by_kind, filed_by)
          values (${docs[0] ?? ''}, 1, ${ids.account}, 'identity_proof', 'identity_proof', ${files[0] ?? ''},
                  true, 'person', ${owner}),
                 (${docs[1] ?? ''}, 2, ${ids.account}, 'electricity_bill', 'electricity_bill', ${files[2] ?? ''},
                  false, 'person', ${owner})`;
        await tx`insert into identity_documents (id, entity_id, account_id, document_id, kind, last4,
                                                 masked_file_id, created_by)
          values (${newId()}, 1, ${ids.account}, ${docs[0] ?? ''}, 'aadhaar', '1234', ${files[1] ?? ''}, ${owner})`;
        await tx`insert into notifications (id, user_id, entity_id, type, subject_type, subject_id, payload_json,
                                            dedupe_key)
          values (${notice}, ${owner}, 2, 'quote_expiring', 'quote', ${newId()},
                  ${tx.json({ accountId: ids.account })}, ${`privacy:${notice}`})`;
      }),
    );
    const requestId = await inHand('erasure', { kind: 'lead', id: ids.lead });
    const done = await run<{ erasure: Answer }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    expect(done.erasure.erased).toMatchObject({ documents: 2, notices: 1, customers: 1 });
    expect(done.erasure.kept).toEqual([{ record: 'audit_trail', count: 1, reason: 'audit_trail' }]);
    const [left] = await asMigrator(
      (m) => m<{ documents: number; identity: number; notices: number }[]>`
        select (select count(*)::int from documents where account_id = ${ids.account}) as documents,
               (select count(*)::int from identity_documents where account_id = ${ids.account}) as identity,
               (select count(*)::int from notifications where id = ${notice}) as notices`,
    );
    expect(left).toEqual({ documents: 0, identity: 0, notices: 0 });
    const marked = await asMigrator(
      (m) => m<{ id: string; entity_id: number; pending: boolean; deleted: boolean }[]>`
        select id, entity_id, bytes_pending as pending, deleted_at is not null as deleted from files
         where id in ${m(files)} order by entity_id, id`,
    );
    expect(marked).toHaveLength(4);
    expect(marked.every((f) => f.pending && f.deleted)).toBe(true);
    const given = await erasedFilesOf(requestId);
    expect(given.map((f) => [f.id, f.entityId]).sort()).toEqual(
      marked.map((f) => [f.id, f.entity_id]).sort(),
    );
    expect(given.some((f) => f.entityId === 2)).toBe(true);
  });
});

/**
 * A customer erased after others were joined into it, one through another (docs/runs/phase7/
 * fu-joined-customers.md): the register holds for the rows of every one of them, on the same
 * checks as a customer erased alone.
 */
describe('a customer two others were joined into, one through the other', () => {
  /** A referral partner is never joined into another customer, so none of these has the rows. */
  const PARTNER_ONLY = new Set([
    'referral_partners',
    'commission_rules',
    'commission_accruals',
    'incentive_accruals',
  ]);

  it('is erased with them, as the register says', async () => {
    const one = await seedCustomerPair();
    const two = await seedCustomerPair();
    const join = (kept: string, merged: string) =>
      run(exec, mergeCustomers, { entityId: 1, keptAccountId: kept, mergedAccountId: merged });
    // One person, typed in three times.
    await onePerson(two.kept.contactId, one.kept.contactId, one.merged.contactId);
    // The first into the second, then the second into the customer who asks.
    await join(one.kept.accountId, one.merged.accountId);
    await join(two.kept.accountId, one.kept.accountId);
    const chain = [two.kept, one.kept, one.merged];
    const control = two.merged;
    const tables: Record<string, PrivacyFixtureRows> = {};
    for (const table of new Set(chain.flatMap((c) => Object.keys(c.rows)))) {
      tables[table] = {
        key: privacyRowKey(table),
        subject: chain.flatMap((c) => c.rows[table] ?? []),
        control: control.rows[table] ?? [],
      };
    }
    // A link of a person to a customer is keyed by the customer, which a join changes: the links
    // are read below, by person.
    const linked = await asMigrator(
      (m) => m<{ n: number }[]>`
        select count(*)::int as n from account_contacts
         where account_id = ${two.kept.accountId}
           and contact_id = any (${chain.map((c) => c.contactId)}::uuid[])`,
    );
    expect(linked[0]?.n).toBe(3);

    const before = await snapshot(tables);
    const requestId = await inHand('erasure', { kind: 'lead', id: two.kept.leadId });
    const done = await run<{ erasure: Answer }>(exec, erasePrivacyRequest, {
      entityId: 1,
      requestId,
      confirm: true,
      seen: await seenNow(requestId, exec),
    });
    const after = await snapshot(tables);
    const erasedFiles = new Set((await erasedFilesOf(requestId)).map((f) => f.id));
    const problems: string[] = [];
    for (const { marker } of chain) {
      for (const entry of PRIVACY_COVERAGE) {
        if (entry.customer === undefined || entry.customer.fate === 'byPurpose') continue;
        if (PARTNER_ONLY.has(entry.table) || entry.table === 'account_contacts') continue;
        problems.push(
          ...check(
            entry.table,
            entry.customer,
            tables[entry.table],
            before,
            after,
            done.erasure,
            marker,
          ),
        );
      }
      problems.push(
        ...checkFiles('customer', tables, before, after, done.erasure, marker, erasedFiles),
      );
    }
    expect([...new Set(problems)]).toEqual([]);
    // Each is kept with its own name, for the orders printed with it.
    expect(done.erasure.kept.find((k) => k.record === 'customer')?.count).toBe(3);
  });
});
