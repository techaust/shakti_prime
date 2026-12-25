import { AsReadChange, newId, type BankDetails, type Principal } from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '@shakti/db/testing';
import { sql } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { executeCommand, executeQuery } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { updateEntity } from '../../src/commands/org/update-entity';
import { databaseOutboxSink as outbox, memoryOutboxSink } from '../../src/outbox/sink';
import type { Logger } from '../../src/ports/logger';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import {
  bankFacts,
  openBankDetails,
  readEntityBankDetails,
  readSealedBankDetails,
} from '../../src/queries/org/bank-details';
import { loadCompanyForPrint } from '../../src/queries/org/company-print';
import { listEntities } from '../../src/queries/org/list-entities';
import { heldCommand, meets } from '../held-command';

afterAll(closeDb);

/** The bank account lives on entity 3 here; the other suites leave it alone. */
const ENTITY = 3;
const cipher = envelopeCipher(localKeyProvider(randomBytes(32).toString('base64')));
const ACCOUNT = {
  bankName: 'State Bank of India',
  accountNumber: '30187264519',
  ifsc: 'SBIN0011528',
  branch: 'Sitapura, Jaipur',
};

let executive: Principal;
let saved: unknown;

beforeAll(async () => {
  executive = await createTestPrincipal('executive', [ENTITY]);
  const [row] = await asMigrator(
    (m) => m<{ bank: unknown }[]>`select bank_json as bank from entities where id = ${ENTITY}`,
  );
  saved = row?.bank ?? null;
  // Another suite's account is sealed under another key, which this one cannot open.
  await asMigrator((m) => m`update entities set bank_json = null where id = ${ENTITY}`);
});

afterAll(async () => {
  await asMigrator(
    (m) =>
      m`update entities set bank_json = ${saved === null ? null : m.json(saved as never)} where id = ${ENTITY}`,
  );
});

/** What a form opened now shows of the account, as the page is given it. */
const seenNow = async () => {
  const [row] = await asMigrator(
    (m) => m<{ bank: unknown }[]>`select bank_json as bank from entities where id = ${ENTITY}`,
  );
  return bankFacts(row?.bank == null ? null : await openBankDetails(cipher, ENTITY, row.bank));
};

const setBank = async (principal: Principal, bankDetails: unknown, entityId = ENTITY) => {
  const seen = await seenNow();
  return asPrincipal(principal, (context) =>
    runCommand(
      updateEntity,
      { context, audit, outbox, fieldCipher: cipher },
      { entityId, bankDetails, seen },
    ),
  );
};

async function auditRow(requestId: string) {
  const [row] = await asMigrator(
    (m) => m<{ input: unknown; before: unknown; after: unknown; outcome: string }[]>`
      select input_json as input, before_json as before, after_json as after, outcome
        from audit_logs where request_id = ${requestId} and command = 'org.entity.update'`,
  );
  return row;
}

describe('org.entity.update: the bank account (docs/07-security.md §5)', () => {
  it('is refused to a General Manager, an agent and the worker principal', async () => {
    for (const role of ['general_manager', 'agent:triage', 'system:workers'] as const) {
      await expect(setBank(principalFor(role, [ENTITY]), ACCOUNT)).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('answers not_found for a company outside the request', async () => {
    const other = await createTestPrincipal('executive', [1]);
    await expect(setBank(other, ACCOUNT)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refuses an account number, IFSC or bank in the wrong shape', async () => {
    for (const wrong of [
      { ...ACCOUNT, accountNumber: '1234' },
      { ...ACCOUNT, accountNumber: '3018 7264 519x' },
      { ...ACCOUNT, ifsc: 'SBIN1011528' },
      { ...ACCOUNT, bankName: 'S' },
      { ...ACCOUNT, swift: 'SBININBB' },
    ]) {
      await expect(setBank(executive, wrong)).rejects.toMatchObject({ code: 'validation_failed' });
    }
  });

  it('is unavailable without a field cipher, and stores nothing', async () => {
    const seen = await seenNow();
    await expect(
      asPrincipal(executive, (context) =>
        runCommand(
          updateEntity,
          { context, audit, outbox },
          {
            entityId: ENTITY,
            bankDetails: ACCOUNT,
            seen,
          },
        ),
      ),
    ).rejects.toMatchObject({ code: 'integration_unavailable' });
  });

  it('stores the account sealed, audits which parts changed and never a figure, and logs none of it (D8)', async () => {
    const lines: string[] = [];
    const logger: Logger = {
      log: (level, event, fields) => {
        lines.push(JSON.stringify({ level, event, fields }));
      },
    };
    const requestId = newId();
    const emitted = memoryOutboxSink();
    await asMigrator((m) => m`update entities set bank_json = null where id = ${ENTITY}`);
    const dto = await executeCommand(
      executive,
      { entityIds: [ENTITY], requestId },
      updateEntity,
      { entityId: ENTITY, bankDetails: ACCOUNT, seen: bankFacts(null) },
      { fieldCipher: cipher, logger },
    );
    expect(dto).toMatchObject({ id: ENTITY, bankDetailsSet: true });
    expect(dto).not.toHaveProperty('bankDetails');

    const [stored] = await asMigrator(
      (m) => m<{ bank: unknown; set: boolean }[]>`
        select bank_json as bank, bank_details_set as set from entities where id = ${ENTITY}`,
    );
    const text = JSON.stringify(stored?.bank);
    expect(stored?.set).toBe(true);
    expect(stored?.bank).toMatchObject({ v: 1, keyId: 'local' });
    for (const clear of Object.values(ACCOUNT)) expect(text).not.toContain(clear);
    expect(await openBankDetails(cipher, ENTITY, stored?.bank)).toEqual(ACCOUNT);

    const row = await auditRow(requestId);
    expect(row).toMatchObject({
      outcome: 'ok',
      before: { bankRecorded: false },
      after: {
        bankRecorded: true,
        bankParts: ['bank_name', 'account_number', 'ifsc', 'branch'],
      },
      input: { entityId: ENTITY, bankRecorded: true },
    });
    const recorded = JSON.stringify(row);
    for (const clear of Object.values(ACCOUNT)) expect(recorded).not.toContain(clear);
    expect(recorded).not.toContain(ACCOUNT.accountNumber.slice(-4));
    for (const line of lines) {
      for (const clear of Object.values(ACCOUNT)) expect(line).not.toContain(clear);
    }
    expect(lines.length).toBeGreaterThan(0);

    // A second account replaces the first: the audit names the parts that differ, nothing more.
    const second = { ...ACCOUNT, accountNumber: '50100213877662', ifsc: 'HDFC0001234' };
    const secondId = newId();
    await asPrincipal(executive, (context) =>
      runCommand(
        updateEntity,
        {
          context: { ...context, requestId: secondId },
          audit,
          outbox: emitted,
          fieldCipher: cipher,
        },
        { entityId: ENTITY, bankDetails: second, seen: bankFacts(ACCOUNT) },
      ),
    );
    expect(await auditRow(secondId)).toMatchObject({
      before: { bankRecorded: true },
      after: { bankRecorded: true, bankParts: ['account_number', 'ifsc'] },
    });

    // The payment redirected: another branch of the bank, under the same last four digits (D8).
    const redirected = {
      ...second,
      accountNumber: '91100213877662',
      ifsc: 'HDFC0009999',
      branch: 'Elsewhere road',
    };
    const redirectedId = newId();
    await asPrincipal(executive, (context) =>
      runCommand(
        updateEntity,
        {
          context: { ...context, requestId: redirectedId },
          audit,
          outbox: emitted,
          fieldCipher: cipher,
        },
        { entityId: ENTITY, bankDetails: redirected, seen: bankFacts(second) },
      ),
    );
    const trail = await auditRow(redirectedId);
    expect(trail).toMatchObject({
      after: { bankRecorded: true, bankParts: ['account_number', 'ifsc', 'branch'] },
    });
    // No figure and no word of either account: not in the trail, not in the event.
    const told = JSON.stringify([trail, await auditRow(secondId), emitted.records]);
    for (const account of [ACCOUNT, second, redirected]) {
      for (const clear of [...Object.values(account), account.accountNumber.slice(-4)]) {
        expect(told).not.toContain(clear);
      }
    }
    expect(emitted.records).toEqual([
      expect.objectContaining({
        type: 'org.entity.updated',
        payload: { fields: ['bankDetails'], v: 1 },
      }),
      expect.objectContaining({ payload: { fields: ['bankDetails'], v: 1 } }),
    ]);

    // Cleared with null: nothing is printed for payment any more.
    await setBank(executive, null);
    const [cleared] = await asMigrator(
      (m) => m<{ bank: unknown; set: boolean }[]>`
        select bank_json as bank, bank_details_set as set from entities where id = ${ENTITY}`,
    );
    expect(cleared).toEqual({ bank: null, set: false });
  });
});

describe('two people on one bank account (H2, AGENTS.md §5)', () => {
  const NEWER = { ...ACCOUNT, accountNumber: '50100213877662', ifsc: 'HDFC0001234' };
  let asha: Principal;
  let ravi: Principal;

  beforeAll(async () => {
    asha = await createTestPrincipal('executive', [ENTITY]);
    ravi = await createTestPrincipal('executive', [ENTITY]);
  });
  beforeEach(async () => {
    await setBank(executive, ACCOUNT);
  });

  const open = (principal: Principal) =>
    executeQuery(principal, { entityIds: [ENTITY] }, (ctx) =>
      readEntityBankDetails(ctx, cipher, ENTITY),
    );
  const press = (
    principal: Principal,
    bankDetails: BankDetails | null,
    seen: unknown,
    requestId = newId(),
  ) =>
    executeCommand(
      principal,
      { entityIds: [ENTITY], requestId },
      updateEntity,
      { entityId: ENTITY, bankDetails, seen },
      { fieldCipher: cipher },
    );
  const refusalOf = async (pressed: Promise<unknown>) => {
    const error = (await pressed.then(
      () => undefined,
      (e: unknown) => e,
    )) as { code: string; details: { reason: string; asRead: unknown } } | undefined;
    expect(error).toMatchObject({ code: 'conflict', details: { reason: 'changed_since_read' } });
    return AsReadChange.parse(error?.details.asRead);
  };
  const stored = async () => (await open(executive)).bankDetails;

  it('refuses the older form, says which parts changed and who did it, and shows no digit', async () => {
    const shown = await open(asha);
    await press(ravi, NEWER, (await open(ravi)).seen);
    const requestId = newId();
    const corrected = { ...ACCOUNT, branch: 'Sitapura Industrial Area' };
    const asRead = await refusalOf(press(asha, corrected, shown.seen, requestId));
    expect(asRead.changed).toEqual(['accountNumber', 'ifsc']);
    expect(asRead.by).toEqual({ kind: 'person', name: expect.any(String) as unknown });
    expect(asRead.at).not.toBeNull();
    // The older number is not back.
    expect(await stored()).toEqual(NEWER);
    // No part of either account, whole or its last four digits: not in the answer, not in the trail.
    const [row] = await asMigrator(
      (m) => m`select * from audit_logs where request_id = ${requestId}`,
    );
    expect(row).toMatchObject({ outcome: 'failed' });
    const said = JSON.stringify([asRead, row]);
    for (const account of [ACCOUNT, NEWER, corrected]) {
      for (const clear of [...Object.values(account), account.accountNumber.slice(-6)]) {
        expect(said).not.toContain(clear);
      }
    }
    // Opened again, the correction is saved on the newer account.
    const again = await open(asha);
    await press(asha, { ...NEWER, branch: corrected.branch }, again.seen);
    expect(await stored()).toEqual({ ...NEWER, branch: corrected.branch });
  });

  it('names who changed the bank account, not who changed something else of the company since', async () => {
    const shown = await open(asha);
    await press(ravi, NEWER, (await open(ravi)).seen);
    await executeCommand(executive, { entityIds: [ENTITY] }, updateEntity, {
      entityId: ENTITY,
      addressLine2: 'Second floor',
    });
    const [name] = await asMigrator(
      (m) =>
        m<{ name: string }[]>`select display_name as name from principals where id = ${ravi.id}`,
    );
    const asRead = await refusalOf(press(asha, ACCOUNT, shown.seen));
    expect(asRead.by).toEqual({ kind: 'person', name: name?.name });
  });

  it('lets a form through whose account is as it was read, whatever else of the company changed', async () => {
    const shown = await open(asha);
    await executeCommand(ravi, { entityIds: [ENTITY] }, updateEntity, {
      entityId: ENTITY,
      addressLine2: 'Third floor',
    });
    // Saved once more with the same parts: sealed anew, and still the same account.
    await press(ravi, ACCOUNT, (await open(ravi)).seen);
    await press(asha, NEWER, shown.seen);
    expect(await stored()).toEqual(NEWER);
  });

  it('refuses a first account over one that somebody gave meanwhile, and a newer one taken away', async () => {
    await press(executive, null, (await open(executive)).seen);
    const none = await open(asha);
    expect(none).toEqual({ entityId: ENTITY, bankDetails: null, seen: bankFacts(null) });
    await press(ravi, NEWER, none.seen);
    const all = ['bankName', 'accountNumber', 'ifsc', 'branch'];
    expect((await refusalOf(press(asha, ACCOUNT, none.seen))).changed).toEqual(all);
    expect((await refusalOf(press(asha, null, none.seen))).changed).toEqual(all);
    expect(await stored()).toEqual(NEWER);
  });

  it('waits for a change that is still open, and is then refused by it', async () => {
    const shown = await open(asha);
    const held = await heldCommand(
      ravi,
      updateEntity,
      { entityId: ENTITY, bankDetails: NEWER, seen: shown.seen },
      { entityIds: [ENTITY] },
      { fieldCipher: cipher },
    );
    const met = await meets(held, () => press(asha, { ...ACCOUNT, branch: 'Bassi' }, shown.seen));
    expect(met).toMatchObject({ waited: true, refused: 'changed_since_read' });
    expect(await stored()).toEqual(NEWER);
  });

  it('asks for what the form showed, and for a page of today', async () => {
    await expect(press(asha, NEWER, undefined)).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'conflict' },
    });
    await expect(press(asha, NEWER, { accountNumber: 'x' })).rejects.toMatchObject({
      code: 'conflict',
      details: { reason: 'conflict' },
    });
    expect(await stored()).toEqual(ACCOUNT);
  });
});

describe('reading a bank account back (docs/07-security.md §5)', () => {
  beforeAll(async () => {
    await setBank(executive, ACCOUNT);
  });

  it('opens it in clear for an Executive and the worker principal only', async () => {
    const read = (principal: Principal) =>
      asPrincipal(principal, (ctx) => readEntityBankDetails(ctx, cipher, ENTITY));
    expect(await read(executive)).toEqual({
      entityId: ENTITY,
      bankDetails: ACCOUNT,
      seen: bankFacts(ACCOUNT),
    });
    expect(await read(principalFor('system:workers', [ENTITY]))).toEqual({
      entityId: ENTITY,
      bankDetails: ACCOUNT,
      seen: bankFacts(ACCOUNT),
    });
    for (const role of [
      'general_manager',
      'accounts',
      'sales_team_lead',
      'tele_caller_cc',
      'agent:triage',
      'agent:chief',
    ] as const) {
      await expect(read(principalFor(role, [ENTITY]))).rejects.toMatchObject({
        code: 'forbidden',
      });
    }
  });

  it('is refused by the database to anyone else, and the sealed column to every request role', async () => {
    const gm = principalFor('general_manager', [ENTITY]);
    await expect(
      asPrincipal(gm, (ctx) => readSealedBankDetails(ctx, ENTITY)),
    ).rejects.toMatchObject({ code: 'forbidden' });
    await expect(
      asPrincipal(gm, (ctx) =>
        ctx.tx.execute(sql`select app.entity_bank_envelope(${ENTITY}::smallint)`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    // Not even an Executive selects the column itself: only the definer reads it.
    await expect(
      asPrincipal(executive, (ctx) =>
        ctx.tx.execute(sql`select bank_json from entities where id = ${ENTITY}`),
      ),
    ).rejects.toMatchObject({ cause: { code: '42501' } });
    const [privileges] = await asMigrator(
      (m) => m<{ user: boolean; reader: boolean; reporter: boolean; set: boolean }[]>`
        select has_column_privilege('app_user', 'entities', 'bank_json', 'SELECT') as user,
               has_column_privilege('app_reader', 'entities', 'bank_json', 'SELECT') as reader,
               has_column_privilege('readonly_reporter', 'entities', 'bank_json', 'SELECT') as reporter,
               has_column_privilege('app_user', 'entities', 'bank_details_set', 'SELECT') as set`,
    );
    expect(privileges).toEqual({ user: false, reader: false, reporter: false, set: true });
  });

  it('answers not_found for a company outside the request, and the definer refuses it', async () => {
    const other = await createTestPrincipal('executive', [1]);
    await expect(
      asPrincipal(other, (ctx) => readEntityBankDetails(ctx, cipher, ENTITY)),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      asPrincipal(other, (ctx) => readSealedBankDetails(ctx, ENTITY)),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('does not open an account copied to another company', async () => {
    const [row] = await asMigrator(
      (m) => m<{ bank: unknown }[]>`select bank_json as bank from entities where id = ${ENTITY}`,
    );
    await expect(openBankDetails(cipher, 4, row?.bank)).rejects.toThrow();
  });

  it('never leaves in the company list, and the print loader reads only its own company', async () => {
    const gm = principalFor('general_manager', [ENTITY]);
    const companies = await asPrincipal(gm, (ctx) => listEntities(ctx));
    expect(JSON.stringify(companies)).not.toContain(ACCOUNT.accountNumber);
    expect(companies.find((c) => c.id === ENTITY)).toMatchObject({ bankDetailsSet: true });

    const worker = principalFor('system:workers', [ENTITY]);
    const read = await asPrincipal(worker, (ctx) => loadCompanyForPrint(ctx, ENTITY));
    expect(read.entity.id).toBe(ENTITY);
    expect(await openBankDetails(cipher, ENTITY, read.sealedBank)).toEqual(ACCOUNT);
    await expect(asPrincipal(worker, (ctx) => loadCompanyForPrint(ctx, 4))).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});
