import { newId, SYSTEM_WORKERS_PRINCIPAL_ID, type Principal } from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  dueMilestone,
  principalFor,
  reminderCustomer,
  type ReminderCustomer,
} from '../../src/testing/index';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, the FN3 row security migration): a
// payment reminder is written only by app.payment_reminder_queue() for the platform
// (finance.reminders.process, which no person's role holds), never changed or removed, at most
// once per milestone and step, per milestone and day and per customer and day, and read with
// finance.read over the order. Company 3 holds this file's rows; every amount is a synthetic test
// value.

const E = 3;
const DAY = '2098-06-01';

/** The database's message for a refused statement (drizzle wraps it as the cause). */
async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

let exec: Principal;
let accounts: Principal;
let accountsOther: Principal;
let lc: Principal;
let customer: ReminderCustomer;
let orderId: string;
let milestoneId: string;
let reminderId: string;
const workers = (): Principal => ({
  ...principalFor('system:workers', [E]),
  id: SYSTEM_WORKERS_PRINCIPAL_ID,
});

/** A reminder row as the queue definer writes it, for the constraint checks. */
const reminderRow = (id: string, milestone: string, days: number, on: string) => sql`
  insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id, account_id,
                                 days_after_due, reminded_on, amount_due, with_upi, thread_id,
                                 message_id, created_by)
  values (${id}, ${E}, ${milestone}, ${orderId}, ${customer.accountId}, ${days}, ${on}, 100.00,
          false, ${customer.threadId}, ${newId()}, ${SYSTEM_WORKERS_PRINCIPAL_ID})`;

beforeAll(async () => {
  exec = await createTestPrincipal('executive');
  accounts = await createTestPrincipal('accounts', [E]);
  accountsOther = await createTestPrincipal('accounts', [1]);
  lc = await createTestPrincipal('tele_caller_lc', [E]);
  customer = await reminderCustomer(E);
  ({ orderId, milestoneId } = await dueMilestone(customer, { dueOn: DAY }));
  reminderId = newId();
  await asMigrator(
    (m) => m`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
               account_id, days_after_due, reminded_on, amount_due, with_upi, thread_id, message_id,
               created_by)
             values (${reminderId}, ${E}, ${milestoneId}, ${orderId}, ${customer.accountId}, 0,
                     ${DAY}, 25000.00, true, ${customer.threadId}, ${newId()},
                     ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
  );
});

afterAll(async () => {
  await closeDb();
});

describe('payment_reminders row security', () => {
  it('is read with finance.read over the order, and by no one else', async () => {
    const read = (who: Principal) =>
      asPrincipal(
        who,
        async (ctx) =>
          (await ctx.tx.execute(
            sql`select id from payment_reminders where id = ${reminderId}`,
          )) as unknown as { id: string }[],
      );
    expect(await read(exec)).toHaveLength(1);
    expect(await read(accounts)).toHaveLength(1);
    expect(await read(customer.owner)).toHaveLength(1);
    // Another caller of the company does not own the customer; Accounts of company 1 act elsewhere.
    expect(await read(lc)).toHaveLength(0);
    expect(await read(accountsOther)).toHaveLength(0);
    expect(await read(await createTestPrincipal('store_manager', [E]))).toHaveLength(0);
  });

  it('is written, changed and removed by no request role, the Executive and the platform included', async () => {
    for (const who of [exec, workers()]) {
      expect(
        await failure(
          asPrincipal(who, (ctx) => ctx.tx.execute(reminderRow(newId(), milestoneId, 3, DAY))),
        ),
      ).toMatch(/permission denied/);
      expect(
        await failure(
          asPrincipal(who, (ctx) =>
            ctx.tx.execute(
              sql`update payment_reminders set amount_due = 1 where id = ${reminderId}`,
            ),
          ),
        ),
      ).toMatch(/permission denied/);
      expect(
        await failure(
          asPrincipal(who, (ctx) =>
            ctx.tx.execute(sql`delete from payment_reminders where id = ${reminderId}`),
          ),
        ),
      ).toMatch(/permission denied/);
    }
  });

  it('never changes, not even for its owner', async () => {
    expect(
      await failure(
        asMigrator(
          (m) => m`update payment_reminders set with_upi = false where id = ${reminderId}`,
        ),
      ),
    ).toMatch(/never changed or removed/);
    expect(
      await failure(asMigrator((m) => m`delete from payment_reminders where id = ${reminderId}`)),
    ).toMatch(/never changed or removed/);
  });

  it('holds a step of a milestone once, a milestone once a day and a customer once a day', async () => {
    const other = await dueMilestone(customer, { dueOn: DAY });
    const insert = (id: string, milestone: string, days: number, on: string) =>
      asMigrator(
        (m) => m`insert into payment_reminders (id, entity_id, payment_milestone_id, sales_order_id,
                   account_id, days_after_due, reminded_on, amount_due, with_upi, thread_id,
                   message_id, created_by)
                 values (${id}, ${E}, ${milestone}, ${orderId}, ${customer.accountId}, ${days},
                         ${on}, 100.00, false, ${customer.threadId}, ${newId()},
                         ${SYSTEM_WORKERS_PRINCIPAL_ID})`,
      );
    // The same step another day.
    expect(await failure(insert(newId(), milestoneId, 0, '2098-06-05'))).toMatch(
      /payment_reminders_milestone_step_unique/,
    );
    // Another step the same day.
    expect(await failure(insert(newId(), milestoneId, 3, DAY))).toMatch(
      /payment_reminders_milestone_day_unique/,
    );
    // Another milestone of the same customer the same day.
    expect(await failure(insert(newId(), other.milestoneId, 0, DAY))).toMatch(
      /payment_reminders_account_day_unique/,
    );
  });
});

describe('the reminder definers', () => {
  it('answer the platform alone', async () => {
    for (const who of [exec, accounts]) {
      for (const query of [
        sql`select * from app.payment_reminders_due(${E}::smallint, ${DAY}::date, '{0,3,7}'::smallint[], null, 10)`,
        sql`select * from app.payment_reminder_facts(${milestoneId}::uuid)`,
        sql`select * from app.payment_reminder_queue(${milestoneId}::uuid, ${DAY}::date, '{0,3,7}'::smallint[], '[]'::jsonb, null)`,
      ]) {
        expect(await failure(asPrincipal(who, (ctx) => ctx.tx.execute(query)))).toMatch(
          /finance.reminders.process is required/,
        );
      }
    }
  });

  it('hold the milestone from the facts to the queue, so the link asks for what is recorded (L2, N1)', async () => {
    const message = await asPrincipal(workers(), async (ctx) => {
      await ctx.tx.execute(sql`select * from app.payment_reminder_facts(${milestoneId}::uuid)`);
      // A payment landing now waits for the reminder's transaction instead of changing the amount.
      return failure(
        asMigrator((m) =>
          m.begin(async (tx) => {
            await tx`set local lock_timeout = '300ms'`;
            await tx`set local session_replication_role = replica`;
            await tx`update payment_milestones set updated_at = now() where id = ${milestoneId}`;
          }),
        ),
      );
    });
    expect(message).toMatch(/lock timeout/);
  });

  it('read nothing of a company outside the request', async () => {
    const outside: Principal = {
      ...principalFor('system:workers', [1]),
      id: SYSTEM_WORKERS_PRINCIPAL_ID,
    };
    expect(
      await failure(
        asPrincipal(outside, (ctx) =>
          ctx.tx.execute(
            sql`select * from app.payment_reminders_due(${E}::smallint, ${DAY}::date, '{0}'::smallint[], null, 10)`,
          ),
        ),
      ),
    ).toMatch(/outside the request/);
    const facts = (await asPrincipal(outside, (ctx) =>
      ctx.tx.execute(sql`select * from app.payment_reminder_facts(${milestoneId}::uuid)`),
    )) as unknown as unknown[];
    expect(facts).toEqual([]);
    expect(
      await failure(
        asPrincipal(outside, (ctx) =>
          ctx.tx.execute(
            sql`select * from app.payment_reminder_queue(${milestoneId}::uuid, ${DAY}::date, '{0}'::smallint[], '[]'::jsonb, null)`,
          ),
        ),
      ),
    ).toMatch(/outside the request/);
  });

  it('finance.reminders.process is platform-only and held by no person’s role', async () => {
    const [row] = await asMigrator(
      (m) => m<{ listed: boolean; held: number }[]>`
        select 'finance.reminders.process' = any (app.platform_only_permissions()) as listed,
               (select count(*)::int from role_permissions rp join roles r on r.id = rp.role_id
                 where rp.permission_key = 'finance.reminders.process'
                   and r.key not like 'system:%') as held`,
    );
    expect(row).toEqual({ listed: true, held: 0 });
  });
});
