import { newId, VOICE_STOP_FLAG, type Principal } from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  asPrincipalOn,
  closeDb,
  createTestPrincipal,
  createTestVoicePrincipal,
  principalFor,
} from '../../src/testing/index';

// Talk to Shakti's stop switch and spend (docs/runs/phase7/fu-voice-fallbacks.md, DATABASE §4.1):
// app.voice_session_open() reads the group's switch at every start and writes nothing while it is
// on, a company's own row under the key changing nothing; app.voice_spend() gives the sums of the
// sessions the request covers to whoever reads the agents' runs, and to no one else. The switch is
// the whole group's, so each test puts it back; the suites run one file at a time.

const clearSwitch = () =>
  asMigrator((m) => m`delete from feature_flags where key = ${VOICE_STOP_FLAG}`);

afterEach(clearSwitch);
afterAll(closeDb);

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (e) {
    const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e;
    return cause instanceof Error ? cause.message : String(cause);
  }
  throw new Error('expected the statement to fail');
}

async function rows<T = Record<string, unknown>>(principal: Principal, query: SQL): Promise<T[]> {
  return asPrincipal(principal, async ({ tx }) => (await tx.execute(query)) as unknown as T[]);
}

async function open(who: Principal, id: string) {
  const [row] = await rows<{ outcome: string; ended_sessions: string[] }>(
    who,
    sql`select outcome, ended_sessions
          from app.voice_session_open(${id}::uuid, '{1}'::smallint[], 'ask', false, 30, 20000, 15)`,
  );
  return row;
}

const setSwitch = (enabled: boolean, entityId: number | null = null) =>
  asMigrator(
    (m) => m`insert into feature_flags (id, key, entity_id, enabled)
             values (${newId()}, ${VOICE_STOP_FLAG}, ${entityId}, ${enabled})
             on conflict (key, entity_id) do update set enabled = excluded.enabled`,
  );

const endedAt = async (id: string) => {
  const [row] = await asMigrator(
    (m) => m<{ ended_at: Date | null }[]>`select ended_at from voice_sessions where id = ${id}`,
  );
  return row === undefined ? 'no session' : row.ended_at;
};

describe('the stop switch in app.voice_session_open', () => {
  it('starts nothing while it is on, writes nothing and leaves the talk under way', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    const running = newId();
    expect(await open(exec, running)).toMatchObject({ outcome: 'started' });

    await setSwitch(true);
    const refused = newId();
    expect(await open(exec, refused)).toEqual({ outcome: 'stopped', ended_sessions: [] });
    expect(await endedAt(refused)).toBe('no session');
    const principals = await asMigrator((m) => m`select id from principals where id = ${refused}`);
    expect(principals).toHaveLength(0);
    // The person's earlier talk is not ended by a start that was refused.
    expect(await endedAt(running)).toBeNull();

    await setSwitch(false);
    expect(await open(exec, newId())).toEqual({ outcome: 'started', ended_sessions: [running] });
  });

  it('is the group’s row alone: a company’s own row neither stops nor starts a talk', async () => {
    const exec = await createTestPrincipal('executive', [1]);
    await setSwitch(true, 1);
    expect(await open(exec, newId())).toMatchObject({ outcome: 'started' });
    await setSwitch(true);
    await setSwitch(false, 1);
    expect(await open(exec, newId())).toMatchObject({ outcome: 'stopped' });
  });
});

interface Spend {
  today_paise: string;
  month_paise: string;
  talks_today: number;
  talks_month: number;
}

describe('app.voice_spend', () => {
  /** A day's start and its month's, far from any other test's sessions. */
  const DAY = '2031-03-10T00:00:00+05:30';
  const MONTH = '2031-03-01T00:00:00+05:30';
  const query = sql`select today_paise::text, month_paise::text, talks_today, talks_month
                      from app.voice_spend(${DAY}::timestamptz, ${MONTH}::timestamptz)`;

  async function session(userId: string, startedAt: string, paise: number, companies: number[]) {
    const id = newId();
    const one = companies.length === 1 ? (companies[0] ?? null) : null;
    await asMigrator(async (m) => {
      await m`insert into principals (id, kind, display_name) values (${id}, 'voice_session', 'test voice')`;
      await m`insert into voice_sessions (id, user_id, entity_id, entity_ids, mode, consent_recording,
                                          started_at, ended_at, minutes, cost_paise, max_minutes)
              values (${id}, ${userId}, ${one}, ${companies}::smallint[], 'ask', false,
                      ${startedAt}::timestamptz, ${startedAt}::timestamptz, 1, ${paise}, 15)`;
    });
    return id;
  }

  it('sums the day and the month of the sessions the request covers, on both pools', async () => {
    const speaker = await createTestPrincipal('executive', [1, 2]);
    const made = [
      // The day's first moment in India, the evening before in UTC, and the moment before it.
      await session(speaker.id, '2031-03-10T00:00:00+05:30', 700, [1]),
      await session(speaker.id, '2031-03-09T23:59:59+05:30', 50, [1]),
      await session(speaker.id, '2031-03-10T11:00:00+05:30', 300, [1, 2]),
      await session(speaker.id, '2031-02-28T23:59:59+05:30', 9_000, [1]),
    ];
    try {
      const gm = await createTestPrincipal('general_manager', [1, 2]);
      const both = { today_paise: '1000', month_paise: '1050', talks_today: 2, talks_month: 3 };
      expect(await rows<Spend>(gm, query)).toEqual([both]);
      const reader = await asPrincipalOn(
        gm,
        'app_reader',
        async ({ tx }) => (await tx.execute(query)) as unknown as Spend[],
      );
      expect([...reader]).toEqual([both]);
      // One company: a talk across two is not that company's to show.
      expect(await rows<Spend>({ ...gm, entityIds: [1] }, query)).toEqual([
        { today_paise: '700', month_paise: '750', talks_today: 1, talks_month: 2 },
      ]);
      expect(await rows<Spend>({ ...gm, entityIds: [3] }, query)).toEqual([
        { today_paise: '0', month_paise: '0', talks_today: 0, talks_month: 0 },
      ]);
    } finally {
      await asMigrator(async (m) => {
        await m`delete from voice_sessions where id = any(${made})`;
        await m`delete from principals where id = any(${made})`;
      });
    }
  });

  it('is refused to anyone without an agent control', async () => {
    const accounts = await createTestPrincipal('accounts', [1]);
    // No row of its own: the suites count the agents of the seed.
    const agent = principalFor('agent:chief', [1]);
    // A talk acts as its person without the controls (SECURITY §3.4).
    const voice = await createTestVoicePrincipal('general_manager', [1]);
    for (const who of [accounts, agent, { ...voice, permissions: [] }]) {
      expect(await failure(rows(who, query))).toMatch(/an agent control is required/);
    }
  });
});
