// The demo data of the screen review (docs/13-client-packs/wireframe-review.md §1a), on a local
// database, or on production's before the group uses it, when the database itself carries the
// owner's mark for made-up data; from the clean start and go-live on it refuses.
// Usage, from the repository root:
//   pnpm --filter web exec tsx scripts/demo-data.ts load [--email-domain <domain>] [--pre-launch-ref <ref>] [--new-links] [--assign]
//   pnpm --filter web exec tsx scripts/demo-data.ts remove [--email-domain <domain>] [--pre-launch-ref <ref>]
// `load` prints each demo account with its role and set-password link; run again, it changes
// nothing (`--new-links` gives the people still invited a fresh link, withdrawing the earlier
// one). Once the demo people have set their passwords, `load --assign` gives the demo leads to
// the demo callers and names who still has to set one. `remove` takes the set off and closes
// every demo account. Both act as the first Executive, through the domain commands only.
//
// The environment comes from the repository's .env, as for every script: the database package
// loads it when imported and opens no connection before the first query, so the target is
// decided below, and the database asked what it holds (its mark), before anything is written.
import { defaultAuthDeps } from '../src/auth/deps';
import { firstExecutive } from '../src/auth/operator-principal';
import { invalidatePrincipal } from '../src/auth/session-principal';
import {
  DEMO_CODE,
  DEMO_MARK,
  DemoAlreadyRemoved,
  demoSet,
  loadDemoData,
  removeDemoData,
  setPasswordLinks,
} from './demo-data-loader';
import { DemoTargetRefused, madeUpDataTarget } from './demo-data-target';

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const action = process.argv[2];
if (action !== 'load' && action !== 'remove') {
  console.error(
    'usage: demo-data.ts load|remove [--email-domain <domain>] [--pre-launch-ref <project ref>] [--new-links] [--assign]',
  );
  process.exit(1);
}

try {
  await madeUpDataTarget(process.env, arg('pre-launch-ref'), (line) => {
    console.log(line);
  });
} catch (error) {
  if (error instanceof DemoTargetRefused) {
    console.error(`refused: ${error.message}`);
    process.exit(1);
  }
  throw error;
}
const emailDomain = (arg('email-domain') ?? 'example.com').trim().toLowerCase();
if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(emailDomain)) {
  console.error(`not an email domain: ${emailDomain}`);
  process.exit(1);
}

const operator = await firstExecutive();
if (operator.kind === 'none') {
  console.error(
    'There is no active Executive on this database. Invite one first (invite-executive).',
  );
  process.exit(1);
}
if (operator.kind === 'not_ready') {
  console.error(
    `The Executive ${operator.name} has not finished signing in (the authenticator app); the demo data waits for that.`,
  );
  process.exit(1);
}
console.log(`acting as: ${operator.name}`);

const deps = defaultAuthDeps();

try {
  const options = {
    operator: operator.principal,
    set: demoSet(),
    emailDomain,
    issueLink: setPasswordLinks(deps),
    newLinks: process.argv.includes('--new-links'),
    assign: process.argv.includes('--assign'),
    forget: (userId: string) => invalidatePrincipal(deps.keyValue, userId),
    log: (line: string) => {
      console.log(line);
    },
  };
  const summary = action === 'load' ? await loadDemoData(options) : await removeDemoData(options);
  console.log(`${String(summary.writes)} changes made`);
  for (const account of summary.accounts) {
    const state =
      action === 'remove'
        ? 'closed'
        : (account.link ??
          'already in place: the link printed before stands (--new-links for a fresh one)');
    console.log(`${account.roleKey}  ${account.email}  ${state}`);
  }
  for (const email of summary.notDemo) {
    console.warn(`warning: ${email} belongs to someone who is not a demo account; left alone`);
  }
  for (const email of summary.waiting) {
    console.warn(`waiting: ${email} has to set a password before its leads are given to it`);
  }
  if (summary.elsewhere.length > 0) {
    console.warn(`demo accounts under another domain: ${summary.elsewhere.join(', ')}`);
  }
  if (action === 'remove' && summary.accounts.length === 0) {
    console.error(
      `No demo account was found at @${emailDomain}: pass the --email-domain the set was loaded with.`,
    );
    process.exit(1);
  }
  console.log(
    action === 'load'
      ? `Every record of the set is marked ${DEMO_MARK}; item and kit codes start ${DEMO_CODE}.`
      : 'Customers, the timeline, the price change log and the Activity log keep their demo rows.',
  );
} catch (error) {
  if (error instanceof DemoAlreadyRemoved) {
    console.error(error.message);
    process.exit(1);
  }
  throw error;
}
process.exit(0);
