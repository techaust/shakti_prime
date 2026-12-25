import { asMigrator } from '@shakti/db/testing';

// Times of a suite's own for rows written straight into the past or the far future: the reports
// count every run and proposal of a company in a period, the suites never clean them, and a period
// drawn at random meets an earlier run's now and then. These read what the companies hold first.

const DAY_MS = 86_400_000;
const addDays = (day: string, days: number): string =>
  new Date(Date.parse(day) + days * DAY_MS).toISOString().slice(0, 10);

/**
 * The first `days` days in India, starting on `first` to `last` (`YYYY-MM-DD`), in which none of
 * the companies has an agent run: name every company the suite writes to. The first rather than
 * any, so one run's period follows the one before and the years hold as many as they can.
 */
export async function freePeriod(input: {
  entityIds: readonly number[];
  days: number;
  first: string;
  last: string;
}): Promise<{ from: string; to: string }> {
  const { entityIds, days, first, last } = input;
  const taken = await asMigrator(
    (m) => m<{ day: string }[]>`
      select distinct (t.at at time zone 'Asia/Kolkata')::date::text as day
        from (select entity_id, created_at as at from agent_runs
              union all
              select entity_id, created_at from agent_actions) t
       where t.entity_id = any(${[...entityIds]})
         and t.at >= ${`${first}T00:00:00+05:30`}::timestamptz
         and t.at < ${`${addDays(last, days)}T00:00:00+05:30`}::timestamptz
       order by day`,
  );
  let from = first;
  for (const { day } of taken) {
    if (day >= addDays(from, days)) break;
    from = addDays(day, 1);
  }
  if (from > last) {
    throw new Error(
      `no ${String(days)} days starting from ${first} to ${last} are free of agent runs in ` +
        `${entityIds.length === 1 ? 'company' : 'companies'} ${entityIds.join(' and ')}: ` +
        'this suite needs a fresh database',
    );
  }
  return { from, to: addDays(from, days - 1) };
}

/** How far apart two moments of the far future are: past the 90 days a promotion's figures cover. */
const FAR_STEP_DAYS = 200;
const FAR_STEPS = 10_000;

/**
 * A run's own moments, some 50 to 5,500 years ahead: a random start, then at each call the next
 * moment after it. No two calls answer the same one, and none lies near an agent's proposal or
 * decision that the company held when the run began.
 */
export async function farMoments(entityId: number): Promise<() => Date> {
  const now = Date.now();
  const taken = await asMigrator(
    (m) => m<{ at: Date }[]>`
      select distinct t.at from agent_actions a
       cross join lateral (values (a.created_at), (a.decided_at)) t (at)
       where a.entity_id = ${entityId} and t.at > now() + interval '40 years'`,
  );
  const steps = taken.map((t) => (t.at.getTime() - now) / DAY_MS / FAR_STEP_DAYS);
  const start = Math.floor(Math.random() * FAR_STEPS);
  let calls = 0;
  return () => {
    while (calls < FAR_STEPS) {
      const step = (50 * 365) / FAR_STEP_DAYS + ((start + calls) % FAR_STEPS);
      calls += 1;
      if (steps.every((other) => Math.abs(other - step) >= 0.75)) {
        return new Date(now + step * FAR_STEP_DAYS * DAY_MS);
      }
    }
    throw new Error(
      `company ${String(entityId)} has agent proposals near every moment of the far future: ` +
        'this suite needs a fresh database',
    );
  };
}
