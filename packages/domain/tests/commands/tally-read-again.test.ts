import {
  newId,
  serializeGrants,
  SYSTEM_MATRIX,
  type Principal,
  type TallyConnectorDto,
  type TallyLedger,
  type TallyVoucher,
} from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, testGstin, testTag } from '@shakti/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { executeCommand } from '../../src/command/execute';
import {
  mapTallyCompany,
  registerTallyConnector,
  revokeTallyConnector,
} from '../../src/commands/tally/connectors';
import { ingestTallyBatch, recordTallySnapshot } from '../../src/commands/tally/ingest';
import { readTallyCompanyAgain } from '../../src/commands/tally/read-again';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { newConnectorKey } from '../../src/tally/connector-key';

// G5 question a (docs/runs/phase5/g5-phase5-exit.md): Tally restored from a backup, where AlterIDs
// go back. An Executive reads the company again (`tally.company.read_again`): the cursor goes back
// to 0 under a new reading, a voucher read again unchanged keeps its state (no reversal), a changed
// one is an alteration, a ledger takes the restored balance, whatever their AlterIDs, and the next
// snapshot tombstones what the restore lost. Every assertion reads this run's own connector.

afterAll(closeDb);

const cipher = envelopeCipher(localKeyProvider(Buffer.alloc(32, 11).toString('base64')));
const RUN = testTag(8);
const COMPANY = `G5 ${RUN} Shakti Supreme`;
const UNREAD = `G5 ${RUN} Shakti Supreme 2027-28`;
let exec: Principal;
let accounts: Principal;
let gm: Principal;
let connector: TallyConnectorDto;
/** A dealer of company 1 whose Tally ledger the connector sends, by its GSTIN. */
const DEALER = newId();
const DEALER_GSTIN = testGstin('08').gstin;

const guidBase = newId();
const guid = (n: number): string => `${guidBase}-${n.toString(16)}`;

function connectorPrincipal(): Principal {
  return {
    id: connector.id,
    kind: 'system',
    roleKey: 'system:tally_connector',
    entityIds: [1],
    permissions: [...SYSTEM_MATRIX['system:tally_connector']],
  };
}

function voucher(n: number, alterId: number, amount = '1000.00'): TallyVoucher {
  return {
    guid: guid(n),
    alterId,
    type: 'receipt',
    typeName: 'Receipt',
    voucherNo: `G5/${n.toString()}`,
    date: '2026-09-27',
    partyName: 'Kisan Agro Traders',
    partyGstin: null,
    buyerOrderNo: null,
    amount,
    isCancelled: false,
    isOptional: false,
    ledgerEntries: [{ ledgerName: 'Kisan Agro Traders', amount }],
    inventoryEntries: [],
  };
}

function ledger(alterId: number, closingBalance: string): TallyLedger {
  return {
    guid: guid(100),
    alterId,
    name: 'Kisan Agro Traders',
    parent: 'Sundry Debtors',
    gstin: DEALER_GSTIN,
    openingBalance: '0.00',
    closingBalance,
    asOf: '2026-09-28',
  };
}

function batch(
  fromAlterId: number,
  maxAlterId: number,
  vouchers: TallyVoucher[],
  ledgers: TallyLedger[] = [],
) {
  return {
    entityId: 1,
    batch: { company: COMPANY, entityCode: 'SS', fromAlterId, maxAlterId, vouchers, ledgers },
  };
}

const readAgain = (company = COMPANY) => ({
  connectorId: connector.id,
  entityId: 1,
  tallyCompany: company,
  reason: 'Tally was restored from the backup of last Monday',
});

async function failure(
  promise: Promise<unknown>,
): Promise<{ code: string | undefined; reason: unknown }> {
  try {
    await promise;
  } catch (e) {
    const err = e as { code?: string; details?: { reason?: unknown } };
    return { code: err.code, reason: err.details?.reason };
  }
  throw new Error('expected the call to fail');
}

async function stored(n: number) {
  const [row] = await asMigrator(
    (m) => m<{ state: string; alter_id: string; generation: number; amount: string }[]>`
      select state, alter_id, generation, amount from tally_vouchers where guid = ${guid(n)}`,
  );
  return row === undefined
    ? undefined
    : {
        state: row.state,
        alterId: Number(row.alter_id),
        generation: row.generation,
        amount: row.amount,
      };
}

async function cursorOf(company: string) {
  const [row] = await asMigrator(
    (m) => m<{ last_alter_id: string; generation: number }[]>`
      select last_alter_id, generation from tally_cursors
       where entity_id = 1 and tally_company = ${company}`,
  );
  return row === undefined
    ? undefined
    : { lastAlterId: Number(row.last_alter_id), generation: row.generation };
}

beforeAll(async () => {
  exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  accounts = await createTestPrincipal('accounts', [1]);
  gm = await createTestPrincipal('general_manager', [1]);
  await asMigrator((m) =>
    m.begin(async (tx) => {
      await tx`insert into accounts (id, type, name, gstin, created_by)
        values (${DEALER}, 'dealer', ${`G5 read again dealer ${RUN}`}, ${DEALER_GSTIN}, ${exec.id})`;
      await tx`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${DEALER}, 1, ${exec.id}, ${exec.id})`;
    }),
  );
  connector = await executeCommand(
    exec,
    { entityIds: [1, 2, 3, 4] },
    registerTallyConnector,
    { name: `G5 read again ${RUN}`, key: newConnectorKey().key },
    { drawnFor: undefined, fieldCipher: cipher },
  );
  for (const tallyCompany of [COMPANY, UNREAD]) {
    connector = await executeCommand(exec, { entityIds: [1, 2, 3, 4] }, mapTallyCompany, {
      connectorId: connector.id,
      tallyCompany,
      entityId: 1,
    });
  }
  // What the BOS read before the restore: three receipts and a dealer's ledger, up to AlterID 10.
  await executeCommand(
    connectorPrincipal(),
    { entityIds: [1] },
    ingestTallyBatch,
    batch(0, 10, [voucher(1, 3), voucher(2, 5), voucher(3, 9)], [ledger(4, '-5000.00')]),
  );
  // Two of them wait in the review queue, as TC3's matcher would leave them.
  await asMigrator(
    (m) => m`update tally_vouchers set state = 'unlinked' where guid in ${m([guid(1), guid(2)])}`,
  );
});

afterAll(async () => {
  await executeCommand(exec, { entityIds: [1, 2, 3, 4] }, revokeTallyConnector, {
    connectorId: connector.id,
  });
});

describe('tally.company.read_again', () => {
  it('is refused to everyone but an Executive, and outside the request’s companies', async () => {
    for (const person of [accounts, gm]) {
      expect(
        await failure(
          executeCommand(person, { entityIds: [1] }, readTallyCompanyAgain, readAgain()),
        ),
      ).toMatchObject({ code: 'forbidden' });
    }
    expect(
      await failure(
        executeCommand(
          connectorPrincipal(),
          { entityIds: [1] },
          readTallyCompanyAgain,
          readAgain(),
        ),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await failure(executeCommand(exec, { entityIds: [2] }, readTallyCompanyAgain, readAgain())),
    ).toMatchObject({ code: 'forbidden' });
    expect(await cursorOf(COMPANY)).toEqual({ lastAlterId: 10, generation: 0 });
  });

  it('refuses a Tally company not linked to the connector, and one nothing was read from', async () => {
    expect(
      await failure(
        executeCommand(exec, { entityIds: [1] }, readTallyCompanyAgain, readAgain('Not linked')),
      ),
    ).toEqual({ code: 'not_found', reason: 'tally_company_not_mapped' });
    expect(
      await failure(
        executeCommand(exec, { entityIds: [1] }, readTallyCompanyAgain, readAgain(UNREAD)),
      ),
    ).toEqual({ code: 'conflict', reason: 'tally_company_not_read' });
  });

  it('sends the cursor back to 0 under a new reading, audited with the reason', async () => {
    const out = await executeCommand(exec, { entityIds: [1] }, readTallyCompanyAgain, readAgain());
    expect(out).toEqual({ entityId: 1, tallyCompany: COMPANY, generation: 1 });
    expect(await cursorOf(COMPANY)).toEqual({ lastAlterId: 0, generation: 1 });
    const [audit] = await asMigrator(
      (m) => m<{ before: Record<string, unknown>; after: Record<string, unknown> }[]>`
        select before_json as before, after_json as after from audit_logs
         where command = 'tally.company.read_again' and outcome = 'ok' and aggregate_id = ${connector.id}`,
    );
    expect(audit?.before).toMatchObject({ tallyCompany: COMPANY, generation: 0, lastAlterId: 10 });
    expect(audit?.after).toMatchObject({
      tallyCompany: COMPANY,
      generation: 1,
      lastAlterId: 0,
      reason: 'Tally was restored from the backup of last Monday',
    });
  });

  it("still counts the company as synced before the new reading's first batch, so the dealer's outstanding stays Tally's", async () => {
    expect(await cursorOf(COMPANY)).toEqual({ lastAlterId: 0, generation: 1 });
    // Company 1 is synced by other suites' connectors too: within this transaction, rolled back,
    // theirs are set aside, so only this run's company read again answers. The request's settings
    // are Accounts', as withRequestContext() sets them.
    const seen = await asMigrator(async (m) => {
      let answer: { synced: boolean; fromTally: boolean; outstanding: string } | undefined;
      await m
        .begin(async (tx) => {
          await tx`update tally_cursors set last_alter_id = 0, generation = 0
                    where entity_id = 1 and tally_company <> ${COMPANY}`;
          await tx`select set_config('app.user_id', ${accounts.id}, true),
                          set_config('app.entity_ids', '{1}', true),
                          set_config('app.role', 'accounts', true),
                          set_config('app.permissions', ${serializeGrants(accounts.permissions)}, true)`;
          const [row] = await tx<{ synced: boolean; from_tally: boolean; outstanding: string }[]>`
            select app.tally_company_synced(1::smallint) as synced,
                   app.dealer_outstanding_from_tally(1::smallint, ${DEALER}::uuid) as from_tally,
                   p.outstanding::numeric(14, 2)::text as outstanding
              from app.dealer_credit_position(1::smallint, ${DEALER}::uuid, null) p`;
          answer =
            row === undefined
              ? undefined
              : { synced: row.synced, fromTally: row.from_tally, outstanding: row.outstanding };
          throw new Error('rolled back');
        })
        .catch((e: unknown) => {
          if (!(e instanceof Error) || e.message !== 'rolled back') throw e;
        });
      return answer;
    });
    // Tally's ledger balance of -5,000 is what the dealer owes.
    expect(seen).toEqual({ synced: true, fromTally: true, outstanding: '5000.00' });
  });

  it('replaces what is read again whatever its AlterID, and reverses only what changed', async () => {
    // The restored Tally: receipt 1 unchanged at a lower AlterID, receipt 2 changed, receipt 3 lost,
    // receipt 4 entered after the restore, the ledger at an earlier balance.
    const out = await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      ingestTallyBatch,
      batch(
        0,
        6,
        [voucher(1, 2), voucher(2, 4, '1500.00'), voucher(4, 6)],
        [ledger(1, '-3000.00')],
      ),
    );
    expect(out.accepted).toEqual({
      vouchersNew: 1,
      vouchersChanged: 1,
      vouchersUnchanged: 1,
      ledgers: 1,
    });
    expect(out.lastAlterId).toBe(6);
    // Unchanged: its place in the review queue kept, stored under the new reading and AlterID.
    expect(await stored(1)).toEqual({
      state: 'unlinked',
      alterId: 2,
      generation: 1,
      amount: '1000.00',
    });
    // Changed: an alteration, matched again by TC3.
    expect(await stored(2)).toEqual({
      state: 'received',
      alterId: 4,
      generation: 1,
      amount: '1500.00',
    });
    expect(await stored(4)).toEqual({
      state: 'received',
      alterId: 6,
      generation: 1,
      amount: '1000.00',
    });
    // Lost in the restore: untouched until the snapshot.
    expect(await stored(3)).toEqual({
      state: 'received',
      alterId: 9,
      generation: 0,
      amount: '1000.00',
    });
    const [led] = await asMigrator(
      (m) => m<{ alter_id: string; closing_balance: string; generation: number }[]>`
        select alter_id, closing_balance, generation from tally_ledgers where guid = ${guid(100)}`,
    );
    expect(led).toEqual({ alter_id: '1', closing_balance: '-3000.00', generation: 1 });
  });

  it('keeps the newest AlterID within the new reading', async () => {
    const out = await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      ingestTallyBatch,
      batch(6, 8, [voucher(1, 8, '1200.00')]),
    );
    expect(out.accepted).toMatchObject({ vouchersChanged: 1 });
    expect(await stored(1)).toEqual({
      state: 'received',
      alterId: 8,
      generation: 1,
      amount: '1200.00',
    });
    // An older version of the same reading does not replace it.
    await asMigrator(
      (m) =>
        m`update tally_cursors set last_alter_id = 0 where entity_id = 1 and tally_company = ${COMPANY}`,
    );
    const stale = await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      ingestTallyBatch,
      batch(0, 8, [voucher(1, 7, '1100.00')]),
    );
    expect(stale.accepted).toMatchObject({ vouchersUnchanged: 1, vouchersChanged: 0 });
    expect(await stored(1)).toMatchObject({ alterId: 8, amount: '1200.00' });
  });

  it('tombstones what the restore lost at the next snapshot', async () => {
    const out = await executeCommand(
      connectorPrincipal(),
      { entityIds: [1] },
      recordTallySnapshot,
      {
        entityId: 1,
        snapshot: {
          company: COMPANY,
          entityCode: 'SS',
          asOf: new Date(Date.now() + 60_000).toISOString(),
          fromDate: '2026-04-01',
          voucherGuids: [guid(1), guid(2), guid(4)],
          ledgerBalances: [],
        },
      },
    );
    expect(out.state).toBe('applied');
    expect(out.response).toMatchObject({ known: 3, tombstoned: 1, missingOnServer: [] });
    expect(await stored(3)).toMatchObject({ state: 'tombstoned' });
    expect(await stored(1)).toMatchObject({ state: 'received' });
  });
});
