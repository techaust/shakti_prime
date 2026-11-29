// The local BOS's side of the 3-day outage rehearsal (docs/03-roadmap-appendix/phase5.md §9.2,
// apps/tally-connector/scripts/outage.ts). Local database only (prepareDatabase refuses any other
// host); never in CI.
//   pnpm --filter @shakti/domain exec tsx tests/spike/tally-outage-bos.ts setup <file> <bosUrl>
//     registers a connector as a made-up Executive, with its key sealed by the local field key
//     (FIELD_ENCRYPTION_KEY, as the local BOS opens it), maps a Tally company of this run to company
//     1, and writes what the rehearsal needs to <file>;
//   pnpm --filter @shakti/domain exec tsx tests/spike/tally-outage-bos.ts check <result> <setup>
//     compares the BOS's cursor and stored vouchers for that Tally company with the result the
//     rehearsal wrote: the cursor at Tally's last AlterID, every voucher once at its latest version,
//     none more; then turns the connector off.
import { newId } from '@shakti/contracts';
import { asMigrator, closeDb, createTestPrincipal, prepareDatabase } from '@shakti/db/testing';
import { readFileSync, writeFileSync } from 'node:fs';
import { executeCommand } from '../../src/command/execute';
import {
  mapTallyCompany,
  registerTallyConnector,
  revokeTallyConnector,
} from '../../src/commands/tally/connectors';
import { envelopeCipher, localKeyProvider } from '../../src/privacy/field-cipher';
import { newConnectorKey } from '../../src/tally/connector-key';

if ((process.env.CI ?? '') !== '') {
  process.stderr.write('the outage rehearsal runs locally, never in CI\n');
  process.exit(1);
}

interface Setup {
  bosUrl: string;
  connectorId: string;
  key: string;
  company: string;
  entityCode: string;
}

interface Result {
  summary: { company: string; lastAlterId: number; expected: [string, number][] }[];
}

async function setup(file: string, bosUrl: string): Promise<void> {
  await prepareDatabase();
  const local = process.env.FIELD_ENCRYPTION_KEY ?? '';
  if (local === '') throw new Error('FIELD_ENCRYPTION_KEY, as the local BOS has it, is needed');
  const cipher = envelopeCipher(localKeyProvider(local));
  const exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  const made = newConnectorKey();
  const connector = await executeCommand(
    exec,
    { entityIds: [1, 2, 3, 4] },
    registerTallyConnector,
    { name: `Outage rehearsal ${newId().slice(-6)}`, key: made.key },
    { fieldCipher: cipher },
  );
  const company = `Outage ${newId().slice(-8)} Shakti Supreme`;
  await executeCommand(exec, { entityIds: [1] }, mapTallyCompany, {
    connectorId: connector.id,
    tallyCompany: company,
    entityId: 1,
  });
  const [entity] = await asMigrator(
    (m) => m<{ code: string }[]>`select code from entities where id = 1`,
  );
  const out: Setup = {
    bosUrl,
    connectorId: connector.id,
    key: made.key,
    company,
    entityCode: entity?.code ?? 'SS',
  };
  writeFileSync(file, `${JSON.stringify(out)}\n`, { mode: 0o600 });
  process.stdout.write(`connector ${connector.id} mapped to ${company}; setup in ${file}\n`);
}

async function check(resultFile: string, setupFile: string): Promise<void> {
  const result = JSON.parse(readFileSync(resultFile, 'utf8')) as Result;
  const mapping = JSON.parse(readFileSync(setupFile, 'utf8')) as Setup;
  const failures: string[] = [];
  for (const s of result.summary) {
    const [cursor] = await asMigrator(
      (m) => m<{ last_alter_id: string }[]>`
        select last_alter_id from tally_cursors where entity_id = 1 and tally_company = ${s.company}`,
    );
    if (Number(cursor?.last_alter_id ?? -1) !== s.lastAlterId) {
      failures.push(
        `cursor ${String(cursor?.last_alter_id)} is not Tally's ${String(s.lastAlterId)}`,
      );
    }
    const stored = await asMigrator(
      (m) => m<{ guid: string; alter_id: string }[]>`
        select guid, alter_id from tally_vouchers where entity_id = 1 and tally_company = ${s.company}`,
    );
    const byGuid = new Map<string, number>();
    for (const row of stored) {
      if (byGuid.has(row.guid)) failures.push(`${row.guid} stored twice`);
      byGuid.set(row.guid, Number(row.alter_id));
    }
    for (const [guid, alterId] of s.expected) {
      const at = byGuid.get(guid);
      if (at === undefined) failures.push(`${guid} lost`);
      else if (at !== alterId) failures.push(`${guid} at ${String(at)}, Tally ${String(alterId)}`);
    }
    if (stored.length !== s.expected.length) {
      failures.push(`${String(stored.length)} stored, Tally holds ${String(s.expected.length)}`);
    }
    process.stdout.write(
      `${s.company}: the BOS holds ${String(stored.length)} vouchers, cursor ${String(cursor?.last_alter_id)}; ${failures.length === 0 ? 'each once at its latest version, none lost' : `${String(failures.length)} problems`}\n`,
    );
  }
  const exec = await createTestPrincipal('executive', [1, 2, 3, 4]);
  await executeCommand(exec, { entityIds: [1] }, revokeTallyConnector, {
    connectorId: mapping.connectorId,
  });
  if (failures.length > 0) {
    process.stderr.write(`${failures.slice(0, 20).join('\n')}\n`);
    process.exitCode = 1;
  }
}

const [mode, first, second] = process.argv.slice(2);
const run =
  mode === 'setup' && first !== undefined && second !== undefined
    ? setup(first, second)
    : mode === 'check' && first !== undefined && second !== undefined
      ? check(first, second)
      : Promise.reject(new Error('use: setup <file> <bosUrl> | check <result> <setup>'));
run.then(
  () => closeDb(),
  async (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
    await closeDb();
  },
);
