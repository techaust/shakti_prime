// The stock audit rehearsal (docs/runs/phase3/g3-phase3-exit.md point 3; the form the audit fills
// in is docs/13-client-packs/stock-audit.md), on a local database or the staging project only,
// never production: the demo data's target guard decides, before anything connects.
// Usage, from the repository root:
//   pnpm --filter web exec tsx scripts/stock-audit-rehearsal.ts run [--companies <a>,<b>] [--staging-ref <ref>]
//   pnpm --filter web exec tsx scripts/stock-audit-rehearsal.ts remove [--companies <a>,<b>] [--staging-ref <ref>]
// `run` makes two hubs marked (rehearsal), 40 items and the stock of two companies, runs one
// scripted whole-hub count per company and hub, posts it, and prints the reconciliation as
// Markdown, quantities only; it ends with an error when the ledger after posting differs from what
// was counted, or the ledger check answers a row for the rehearsal's bins. `remove` writes off what
// the rehearsal left, with its reason, and archives its hubs and items. Both act as the first
// Executive, through the domain commands only. The companies are the Executive's first two unless
// named.
import { firstExecutive } from '../src/auth/operator-principal';
import { DemoTargetRefused, demoTarget, type DemoTarget } from './demo-data-target';
import { RehearsalRefused, removeRehearsal, runRehearsal } from './stock-audit-rehearsal-loader';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const action = process.argv[2];
if (action !== 'run' && action !== 'remove') {
  console.error(
    'usage: stock-audit-rehearsal.ts run|remove [--companies <a>,<b>] [--staging-ref <project ref>]',
  );
  process.exit(1);
}

let target: DemoTarget;
try {
  target = demoTarget(process.env, arg('staging-ref'));
} catch (error) {
  if (error instanceof DemoTargetRefused) {
    console.error(`refused: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
console.log(
  target.kind === 'local'
    ? 'target: the database on this machine'
    : `target: the staging project ${target.projectRef}`,
);

const operator = await firstExecutive();
if (operator.kind === 'none') {
  console.error(
    'There is no active Executive on this database. Invite one first (invite-executive).',
  );
  process.exit(1);
}
if (operator.kind === 'not_ready') {
  console.error(
    `The Executive ${operator.name} has not finished signing in (the authenticator app); the rehearsal waits for that.`,
  );
  process.exit(1);
}
console.log(`acting as: ${operator.name}`);

const named = arg('companies')
  ?.split(',')
  .map((c) => Number(c.trim()));
const companies = named ?? operator.principal.entityIds.slice(0, 2);
const [first, second] = companies;
if (
  companies.length !== 2 ||
  first === undefined ||
  second === undefined ||
  first === second ||
  !companies.every((c) => operator.principal.entityIds.includes(c))
) {
  console.error('Name two different companies the Executive holds, as --companies 1,2.');
  process.exit(1);
}

const log = (line: string) => {
  console.log(line);
};
try {
  if (action === 'run') {
    const result = await runRehearsal({
      operator: operator.principal,
      entityIds: [first, second],
      log,
    });
    console.log('');
    console.log(result.markdown);
    if (!result.passed) {
      console.error('The rehearsal did not reconcile: see the lines marked no above.');
      process.exit(1);
    }
  } else {
    const removed = await removeRehearsal({
      operator: operator.principal,
      entityIds: [first, second],
      log,
    });
    console.log(
      `written off: ${String(removed.writtenOff)} balances; hubs archived: ${removed.hubs.join(', ')}; items archived: ${String(removed.items)}`,
    );
    console.log(
      'The movements and the Activity log keep the rehearsal’s rows, marked (rehearsal).',
    );
  }
} catch (error) {
  if (error instanceof RehearsalRefused) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
process.exit(0);
