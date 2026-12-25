import {
  CALL_TRANSCRIPT_FAILURES,
  CALL_TRANSCRIPT_REQUEST_MINUTES,
  FINAL_TRANSCRIPT_FAILURES,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  principalFor,
} from '../../src/testing/index';
import { crmFixture, type CrmFixture } from '../fixtures/crm';

// A call transcription that failed (docs/runs/phase7/fu-voice-fallbacks.md, DATABASE §4.1): the
// platform alone records why, for a completed call without a transcript; it is read with the call,
// so with its lead; and a person whose lead grant covers the call asks for it again, once per
// failure, while its recording is kept and the recording is not itself the cause. No request
// writes the columns directly.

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

const workers = (entityIds: number[] = [1]): Principal => ({
  ...principalFor('system:workers', entityIds, { id: SYSTEM_WORKERS_PRINCIPAL_ID }),
  kind: 'system',
});

let fx: CrmFixture;
let lead: string;

/** A completed call on lead A with its recording kept, or as `options` say. */
async function call(options: { status?: string; recording?: boolean } = {}): Promise<string> {
  const id = newId();
  const file = newId();
  const recorded = options.recording ?? true;
  await asMigrator(async (m) => {
    if (recorded) {
      await m`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size, sha256, status, created_by)
              values (${file}, 1, 'call_recording', 'local', ${`1/call_recording/${file}.wav`},
                      'call-recording.wav', 'audio/wav', 10, ${'e'.repeat(64)}, 'ready', ${SYSTEM_WORKERS_PRINCIPAL_ID})`;
    }
    await m`insert into provider_calls (id, entity_id, opportunity_id, caller_id, direction, series, purpose, status, started_at, recording_file_id)
            values (${id}, 1, ${lead}, ${fx.principals.a.id}, 'outbound', '140', 'promotional',
                    ${options.status ?? 'completed'}, now(), ${recorded ? file : null})`;
  });
  return id;
}

const record = async (who: Principal, id: string, why: string, entity = 1) =>
  (
    await rows<{ outcome: string }>(
      who,
      sql`select app.record_transcript_failure(${entity}::smallint, ${id}::uuid, ${why}) as outcome`,
    )
  )[0]?.outcome;

const retry = async (who: Principal, id: string, entity = 1) =>
  (
    await rows<{ outcome: string }>(
      who,
      sql`select app.retry_call_transcript(${entity}::smallint, ${id}::uuid) as outcome`,
    )
  )[0]?.outcome;

const seen = async (who: Principal, id: string) =>
  (
    await rows<{ transcript_failure: string | null; asked: boolean }>(
      who,
      sql`select transcript_failure, transcript_requested_at is not null as asked
            from provider_calls where id = ${id}`,
    )
  )[0];

beforeAll(async () => {
  fx = await crmFixture();
  lead = fx.leads.a[0] ?? '';
});

describe('app.record_transcript_failure', () => {
  it('is the platform’s alone, in a company of the request', async () => {
    const id = await call();
    for (const who of [
      fx.principals.a,
      fx.principals.gm,
      principalFor('executive', [1]),
      principalFor('agent:copilot', [1]),
    ]) {
      expect(await failure(record(who, id, 'unreadable'))).toMatch(/calls.process is required/);
    }
    expect(await failure(record(workers([2]), id, 'unreadable'))).toMatch(/outside the request/);
    // The company named is the call's, or there is no such call.
    expect(await record(workers([1, 2]), id, 'unreadable', 2)).toBe('missing');
    expect(await record(workers(), newId(), 'unreadable')).toBe('missing');
  });

  it('is recorded once and read with the call’s lead', async () => {
    const id = await call();
    expect(await record(workers(), id, 'service_unavailable')).toBe('recorded');
    expect(await record(workers(), id, 'service_unavailable')).toBe('unchanged');
    expect(await record(workers(), id, 'timed_out')).toBe('recorded');
    const shown = { transcript_failure: 'timed_out', asked: false };
    expect(await seen(fx.principals.a, id)).toEqual(shown);
    expect(await seen(fx.principals.l, id)).toEqual(shown);
    expect(await seen(fx.principals.b, id)).toBeUndefined();
    expect(await seen(fx.principals.d, id)).toBeUndefined();
    expect(await failure(record(workers(), id, 'Sarvam said 503'))).toMatch(
      /provider_calls_transcript_failure_check/,
    );
  });

  it('is never kept for a call that did not complete or has its transcript', async () => {
    expect(await record(workers(), await call({ status: 'no_answer' }), 'unreadable')).toBe(
      'unchanged',
    );
    const id = await call();
    expect(await record(workers(), id, 'service_unavailable')).toBe('recorded');
    // A later delivery attaches one: the failure goes with it, and no late failure hides it.
    const file = newId();
    const [attached] = await rows<{ outcome: string }>(
      workers(),
      sql`select outcome from app.attach_call_transcript(1::smallint, ${id}::uuid, ${file}::uuid,
            'local', ${`1/call_transcript/${file}.txt`}, 10, ${'f'.repeat(64)})`,
    );
    expect(attached?.outcome).toBe('attached');
    expect(await seen(fx.principals.a, id)).toEqual({ transcript_failure: null, asked: false });
    expect(await record(workers(), id, 'unreadable')).toBe('unchanged');
    expect(await retry(fx.principals.a, id)).toBe('not_failed');
  });

  it('is written by no request directly, a dial’s insert included', async () => {
    const id = await call();
    expect(
      await failure(
        rows(
          fx.principals.a,
          sql`update provider_calls set transcript_failure = 'unreadable' where id = ${id}`,
        ),
      ),
    ).toMatch(/permission denied/);
    // The table's check holds for whoever writes: a call still open has no failure.
    expect(
      await failure(
        asMigrator(
          (
            m,
          ) => m`insert into provider_calls (id, entity_id, opportunity_id, caller_id, direction, series,
                                               purpose, status, started_at, transcript_failure, transcript_failed_at)
                   values (${newId()}, 1, ${lead}, ${fx.principals.a.id}, 'outbound', '140', 'promotional',
                           'dialling', now(), 'unreadable', now())`,
        ),
      ),
    ).toMatch(/provider_calls_transcript_failed_check/);
  });
});

describe('app.retry_call_transcript', () => {
  it('is for a person whose lead grant covers the call, in a company of the request', async () => {
    const id = await call();
    await record(workers(), id, 'service_unavailable');
    // Another caller, another company's caller and a colleague without the lead: no such call.
    expect(await retry(fx.principals.b, id)).toBe('missing');
    expect(await failure(retry(fx.principals.d, id))).toMatch(/outside the request/);
    // The company named is the call's, or there is no such call.
    expect(await retry(await createTestPrincipal('executive', [1, 2]), id, 2)).toBe('missing');
    for (const who of [principalFor('agent:copilot', [1]), workers()]) {
      expect(await failure(retry(who, id))).toMatch(/only a person/);
    }
    const none = { ...fx.principals.a, permissions: [] };
    expect(await retry(none, id)).toBe('missing');
    expect(await seen(fx.principals.a, id)).toMatchObject({
      transcript_failure: 'service_unavailable',
    });

    expect(await retry(fx.principals.a, id)).toBe('requested');
    expect(await seen(fx.principals.a, id)).toEqual({ transcript_failure: null, asked: true });
    // Pressed twice, or by their team lead as well: nothing failed is left to ask for.
    expect(await retry(fx.principals.l, id)).toBe('not_failed');
    // Failed again, it may be asked for again.
    expect(await record(workers(), id, 'timed_out')).toBe('recorded');
    expect(await retry(fx.principals.l, id)).toBe('requested');
  });

  it('takes every failure but those the recording itself causes, as the contract lists them', async () => {
    const final: readonly string[] = FINAL_TRANSCRIPT_FAILURES;
    for (const why of CALL_TRANSCRIPT_FAILURES) {
      const id = await call();
      await record(workers(), id, why);
      expect([why, await retry(fx.principals.a, id)]).toEqual([
        why,
        final.includes(why) ? 'final' : 'requested',
      ]);
    }
  });

  it('takes a request lost with its worker as failed after its hour, not before nor while it is held', async () => {
    const id = await call();
    await record(workers(), id, 'service_unavailable');
    expect(await retry(fx.principals.a, id)).toBe('requested');
    const asked = (minutesAgo: number) =>
      asMigrator(
        (m) => m`update provider_calls
                    set transcript_requested_at = now() - make_interval(mins => ${minutesAgo})
                  where id = ${id}`,
      );
    await asked(CALL_TRANSCRIPT_REQUEST_MINUTES - 1);
    expect(await retry(fx.principals.a, id)).toBe('not_failed');
    await asked(CALL_TRANSCRIPT_REQUEST_MINUTES);
    const run = newId();
    const hold = (seconds: number) =>
      rows(
        workers(),
        sql`select app.hold_call_summary(1::smallint, ${id}::uuid, ${run}::uuid, ${seconds})`,
      );
    await hold(60);
    expect(await retry(fx.principals.a, id)).toBe('not_failed');
    await hold(0);
    // Asked for again, it has another hour of its own.
    expect(await retry(fx.principals.a, id)).toBe('requested');
    expect(await retry(fx.principals.a, id)).toBe('not_failed');
    // And a call whose transcript came is never asked for again, however long ago it was.
    await asked(CALL_TRANSCRIPT_REQUEST_MINUTES * 24);
    const file = newId();
    await rows(
      workers(),
      sql`select outcome from app.attach_call_transcript(1::smallint, ${id}::uuid, ${file}::uuid,
            'local', ${`1/call_transcript/${file}.txt`}, 10, ${'f'.repeat(64)})`,
    );
    expect(await retry(fx.principals.a, id)).toBe('not_failed');
  });

  it('is refused once the recording is no longer kept', async () => {
    const id = await call();
    await record(workers(), id, 'service_unavailable');
    await asMigrator(
      (m) => m`update files set deleted_at = now()
                where id = (select recording_file_id from provider_calls where id = ${id})`,
    );
    expect(await retry(fx.principals.a, id)).toBe('recording_gone');
    expect(await seen(fx.principals.a, id)).toEqual({
      transcript_failure: 'service_unavailable',
      asked: false,
    });
  });
});

describe('app.hold_call_summary', () => {
  const hold = async (who: Principal, id: string, run: string, seconds = 60, entity = 1) =>
    (
      await rows<{ outcome: string }>(
        who,
        sql`select app.hold_call_summary(${entity}::smallint, ${id}::uuid, ${run}::uuid, ${seconds}) as outcome`,
      )
    )[0]?.outcome;

  it('is the platform’s alone, for a completed call of a company of the request', async () => {
    const id = await call();
    for (const who of [fx.principals.a, fx.principals.gm, principalFor('agent:copilot', [1])]) {
      expect(await failure(hold(who, id, newId()))).toMatch(/calls.process is required/);
    }
    expect(await failure(hold(workers([2]), id, newId()))).toMatch(/outside the request/);
    expect(await hold(workers([1, 2]), id, newId(), 60, 2)).toBe('missing');
    expect(await hold(workers(), await call({ status: 'no_answer' }), newId())).toBe('missing');
    expect(await failure(hold(workers(), id, newId(), 601))).toMatch(/ten minutes/);
  });

  it('is one run’s until it lets go, and ends by itself', async () => {
    const id = await call();
    const [first, second] = [newId(), newId()];
    expect(await hold(workers(), id, first)).toBe('held');
    expect(await hold(workers(), id, second)).toBe('busy');
    // Another run lets go of nothing but its own.
    await hold(workers(), id, second, 0);
    expect(await hold(workers(), id, second)).toBe('busy');
    await hold(workers(), id, first, 0);
    // Held for the seconds asked for, by the database's clock.
    const at = async () =>
      (
        await asMigrator(
          (m) => m<{ at: number }[]>`
        select extract(epoch from clock_timestamp())::float8 as at`,
        )
      )[0]?.at ?? 0;
    const before = await at();
    expect(await hold(workers(), id, second, 90)).toBe('held');
    const after = await at();
    const [claim] = await asMigrator(
      (m) => m<{ until: number }[]>`
        select extract(epoch from summary_claimed_until)::float8 as until
          from provider_calls where id = ${id}`,
    );
    expect(claim?.until).toBeGreaterThanOrEqual(before + 90);
    expect(claim?.until).toBeLessThanOrEqual(after + 90);
    expect(await hold(workers(), id, first)).toBe('busy');
    // Its time runs out: set here, since a second waited for could run out before the line above.
    await asMigrator(
      (m) =>
        m`update provider_calls set summary_claimed_until = clock_timestamp() where id = ${id}`,
    );
    expect(await hold(workers(), id, first)).toBe('held');
  });

  it('is given to one of two connections that ask at the same moment', async () => {
    const id = await call();
    const [first, second] = [newId(), newId()];
    let waiting: Promise<string | undefined> | undefined;
    let settled = false;
    // The first holds the call in a transaction still open while the second asks on another one.
    const held = await asPrincipal(workers(), async ({ tx }) => {
      const [row] = (await tx.execute(
        sql`select app.hold_call_summary(1::smallint, ${id}::uuid, ${first}::uuid, 60) as outcome`,
      )) as unknown as { outcome: string }[];
      waiting = hold(workers(), id, second).finally(() => {
        settled = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(settled).toBe(false);
      return row?.outcome;
    });
    expect(held).toBe('held');
    expect(await waiting).toBe('busy');
  });
});
