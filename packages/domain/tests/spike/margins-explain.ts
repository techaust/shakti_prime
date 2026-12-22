// RP1b margins plans (docs/runs/phase6/rp1b-margins.md point 9):
// `pnpm --filter @shakti/domain exec tsx tests/spike/margins-explain.ts`.
// Builds its data with FN6's and HR3's own spike seeds (imported, never copied): 4 companies of
// 1,000 jobs each (about 30 job cost entries and 2 linked Tally vouchers a job, confirmed over the
// last 300 days), and HR3's 2,000 payees of company 2 with a closed month of 1990. Then, under row
// security as `app_user` and as `app_reader`, prints `EXPLAIN (ANALYZE, BUFFERS)` of every
// statement and each read's whole time: the Executive home's margins of one company (Accounts and
// the Executive) and of the group at `all` (the Executive); the job-cost variance's `job` view
// paging through FN6's list to its cap of 500 jobs (each statement's time, with the first and the
// last page's plans in full), and its engineer view; and the incentive statements paging through
// HR3's month to its cap of 500 payees. Removes what it made at the end. Local database only
// (prepareDatabase refuses any other host). Not part of CI.
import type { Principal } from '@shakti/contracts';
import { withRequestContext, type RequestContext } from '@shakti/db';
import {
  closeDb,
  createTestPrincipal,
  createTestUser,
  prepareDatabase,
  principalFor,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { homeMargins, homeMarginsGroup } from '../../src/queries/home/margins';
import { readIncentiveStatements, readJobCostVariance } from '../../src/queries/reports/index';
import { remove as removeIncentives, seed as seedIncentives } from './incentives-explain';
import { remove as removeJobs, seed as seedJobs } from './job-costs-explain';

const COMPANIES = [1, 2, 3, 4];
const INCENTIVE_COMPANY = 2;
const INCENTIVE_MONTH = '1990-06';

function write(text: string): void {
  process.stdout.write(`${text}\n`);
}

/**
 * Runs the read in a read-only request on the pool asked for. Every statement is explained first
 * (then run, so the read goes on as it would): `full` prints a statement's whole plan, else only
 * its planning and execution times. The read's own time, without the explaining, is taken from a
 * second run.
 */
async function explainRead(
  label: string,
  who: Principal,
  reader: boolean,
  read: (ctx: RequestContext) => Promise<unknown>,
  full: (statement: number) => boolean = () => true,
): Promise<void> {
  const pool = reader ? 'app_reader' : 'app_user';
  write(`\n##### ${label} (${pool}) #####`);
  await withRequestContext(
    who,
    {},
    async (ctx) => {
      let n = 0;
      const explaining = new Proxy(ctx.tx, {
        get(target, key, receiver) {
          if (key !== 'execute') return Reflect.get(target, key, receiver) as unknown;
          return async (q: SQL) => {
            n += 1;
            const plan = (await target.execute(
              sql`explain (analyze, buffers, costs off) ${q}`,
            )) as unknown as Record<string, string>[];
            const lines = plan.map((r) => Object.values(r)[0] ?? '');
            write(
              full(n)
                ? `--- statement ${String(n)}\n${lines.join('\n')}`
                : `--- statement ${String(n)}: ${lines.filter((l) => /Planning Time|Execution Time/.test(l)).join('; ')}`,
            );
            return target.execute(q);
          };
        },
      });
      await read({ ...ctx, tx: explaining });
    },
    { readOnly: true, reader },
  );
  const started = performance.now();
  await withRequestContext(who, {}, (ctx) => read(ctx), { readOnly: true, reader });
  write(`=== ${label} (${pool}): ${(performance.now() - started).toFixed(1)} ms in all`);
}

function istDaysAgo(days: number): string {
  return new Date(Date.now() + 5.5 * 3_600_000 - days * 86_400_000).toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  await prepareDatabase();
  const accountsRow = await createTestPrincipal('accounts', [1]);
  const accounts = principalFor('accounts', [1], { id: accountsRow.id });
  const exec = principalFor('executive', COMPANIES, {
    id: (await createTestPrincipal('executive')).id,
  });
  const engineers = new Map<number, string>();
  for (const e of COMPANIES) {
    engineers.set(
      e,
      (await createTestUser([{ entityId: e, roleKey: 'field_engineer' }], { name: 'JCX/eng' })).id,
    );
  }
  await seedJobs(accountsRow.id, engineers);
  await seedIncentives(exec.id);
  const hr = principalFor('hr_admin', [INCENTIVE_COMPANY]);
  const year = { from: istDaysAgo(365), to: istDaysAgo(0) };
  const now = new Date();
  const oneCompany = (who: Principal) => ({ ...who, entityIds: [1] });

  for (const reader of [false, true]) {
    await explainRead('home: margin on jobs of company 1, Accounts', accounts, reader, (ctx) =>
      homeMargins(ctx, now),
    );
    await explainRead(
      'home: margin on jobs of company 1, the Executive',
      oneCompany(exec),
      reader,
      (ctx) => homeMargins(ctx, now),
    );
    await explainRead('home: the group by company, the Executive', exec, reader, (ctx) =>
      homeMarginsGroup(ctx, now),
    );
    // The job view pages FN6's list 50 at a time: 11 pages for 501 jobs, each two statements
    // (the page, its revenue), then the summary's two. The first and the last page's in full.
    await explainRead(
      'job-cost variance: each job of a year to the cap, Accounts',
      accounts,
      reader,
      (ctx) => readJobCostVariance(ctx, { entityId: 1, ...year }, now),
      (n) => n <= 2 || n === 21 || n === 22,
    );
    await explainRead(
      'job-cost variance: by engineer over a year, Accounts',
      accounts,
      reader,
      (ctx) => readJobCostVariance(ctx, { entityId: 1, ...year, view: 'engineer' }, now),
    );
    // HR3's month 50 payees a page: 11 pages for 501, each three statements; the first in full.
    await explainRead(
      'incentive statements: a closed month of 2,000 payees to the cap, HR',
      hr,
      reader,
      (ctx) =>
        readIncentiveStatements(ctx, { entityId: INCENTIVE_COMPANY, month: INCENTIVE_MONTH }),
      (n) => n <= 3,
    );
  }
  await removeIncentives();
  await removeJobs();
  await closeDb();
}

await main();
