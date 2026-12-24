import { hasGrant, type VoiceSpend } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { moneyFromPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';

/**
 * What talking to Shakti cost today and this month (IST), with the talks started, over the talks
 * whose companies the request covers (`app.voice_spend()`: the sums only, never a person's talk).
 * Narrowed to one company, a talk across several is left out, since its cost is not that company's
 * alone. Read by whoever reads the agents' runs; nothing for anyone else.
 */
export async function readVoiceSpend(
  ctx: Pick<RequestContext, 'tx' | 'principal'>,
  now: Date,
): Promise<VoiceSpend> {
  const perms = ctx.principal.permissions;
  const reads =
    hasGrant(perms, 'agents.autonomy.write', 'entity') ||
    hasGrant(perms, 'agents.killswitch', 'entity');
  const day = istCalendarDate(now);
  const rows = reads
    ? ((await ctx.tx.execute(sql`
        select today_paise::text as today, month_paise::text as month, talks_today, talks_month
          from app.voice_spend(${`${day}T00:00:00+05:30`}::timestamptz,
                               ${`${day.slice(0, 8)}01T00:00:00+05:30`}::timestamptz)`)) as unknown as {
        today: string;
        month: string;
        talks_today: number;
        talks_month: number;
      }[])
    : [];
  const [row] = rows;
  return {
    today: moneyFromPaise(BigInt(row?.today ?? 0)),
    monthToDate: moneyFromPaise(BigInt(row?.month ?? 0)),
    talksToday: row?.talks_today ?? 0,
    talksMonthToDate: row?.talks_month ?? 0,
  };
}
