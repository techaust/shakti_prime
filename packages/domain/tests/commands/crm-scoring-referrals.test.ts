import {
  newId,
  SYSTEM_MATRIX,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  type Principal,
  type Segment,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestPrincipal,
  createTestTeam,
  principalFor,
  testPhone,
  testTag,
} from '@shakti/db/testing';
import { sql, type SQL } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit, memoryAuditSink } from '../../src/audit/sink';
import type { AnyCommand } from '../../src/command/define-command';
import { executeCommand } from '../../src/command/execute';
import { runCommand } from '../../src/command/run-command';
import { createLead } from '../../src/commands/crm/create-lead';
import { addNote } from '../../src/commands/crm/customer';
import {
  createReferralPartner,
  setCommissionRule,
  setReferralPartner,
} from '../../src/commands/crm/referrals';
import { refreshLeadScores, rescoreLead, setScoreRules } from '../../src/commands/crm/score-rules';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { listLeads } from '../../src/queries/crm/list-leads';
import {
  listCodedReferralPartners,
  listCommissionRules,
  listReferralPartners,
} from '../../src/queries/crm/pipeline-settings';
import { withOpened } from '../fixtures/opened';
import { asShown } from '../as-shown';
import { expectHeldToPage } from '../held-to-page';

// Score rules are matched to a district of this run only, so rescoring never changes another
// suite's leads; every rule, partner code and commission rule written here is removed afterwards.

const RUN = testTag(8);
const DISTRICT = `District ${RUN}`;
const partners: string[] = [];

let exec: Principal;
let execOne: Principal;
let execTwo: Principal;
let gm: Principal;
let gmTwo: Principal;
let caller: Principal;
let teamId: string;

beforeAll(async () => {
  teamId = await createTestTeam(1, 'scoring team');
  exec = await createTestPrincipal('executive');
  execOne = await createTestPrincipal('executive', [1]);
  execTwo = await createTestPrincipal('executive', [2]);
  gm = await createTestPrincipal('general_manager', [1]);
  gmTwo = await createTestPrincipal('general_manager', [2]);
  caller = await createTestPrincipal('tele_caller_cc', [1], { teamId });
});

afterAll(async () => {
  await asMigrator(async (m) => {
    const actors = [exec.id, execOne.id, execTwo.id];
    await m`delete from lead_score_rules where created_by = any(${actors}::uuid[])`;
    await m`delete from commission_rules where created_by = any(${actors}::uuid[])`;
    await m`update opportunities set referral_partner_id = null
             where referral_partner_id = any(${partners}::uuid[])`;
    await m`delete from commission_rules where partner_id = any(${partners}::uuid[])`;
    await m`delete from referral_partners where account_id = any(${partners}::uuid[])`;
    // The leads of this run go back to the base, as they would once their rules are gone.
    await m`update opportunities set score = 50, score_reasons_json = '[]'::jsonb,
              score_changed_at = null, score_changed_by = null
             where created_by = ${caller.id}`;
  });
  await closeDb();
});

function run(principal: Principal, command: AnyCommand, input: unknown): Promise<unknown> {
  return asShown(principal, command, input).then((shown) =>
    asPrincipal(principal, (context) => runCommand(command, { context, audit, outbox }, shown)),
  );
}

function refusal(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (e: unknown) => e,
  );
}

function phone(): string {
  return testPhone();
}

/** A lead of company 1 owned by `caller`, its site in this run's district. */
async function lead(
  accountType = 'farm',
  district = DISTRICT,
): Promise<{ id: string; accountId: string }> {
  const created = (await run(caller, createLead, {
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Scoring customer', phone: phone() },
    account: { type: accountType },
    site: { type: 'borewell', village: 'Scoring village' },
  })) as { id: string; account: { id: string } };
  await asMigrator(
    (m) => m`update customer_sites set district = ${district}
              where id = (select site_id from opportunities where id = ${created.id})`,
  );
  return { id: created.id, accountId: created.account.id };
}

async function scoreOf(id: string) {
  const [row] = await asMigrator(
    (m) => m<{ score: number; reasons: unknown; by: string | null; partner: string | null }[]>`
      select score, score_reasons_json as reasons, score_changed_by as by,
             referral_partner_id as partner
        from opportunities where id = ${id}`,
  );
  return row;
}

/** A save from a page opened at this moment. */
const opened = <I extends { entityId: number | null; segment: Segment | null }>(input: I) =>
  withOpened('lead_score_rules', input);

const districtRule = (points: number, district = DISTRICT) => ({
  factor: 'district',
  match: { districts: [district] },
  points,
});

describe('crm.score_rule.set', () => {
  it('is refused to a role without crm.config.write, to an agent, and outside the request', async () => {
    const input = { entityId: 1, segment: null, opened: [], rules: [districtRule(10)] };
    for (const principal of [gm, caller, principalFor('agent:triage', [1])]) {
      expect(await refusal(run(principal, setScoreRules, input))).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(await refusal(run(execOne, setScoreRules, { ...input, entityId: 2 }))).toMatchObject({
      details: { reason: 'config_company_scope' },
    });
    expect(await refusal(run(execOne, setScoreRules, { ...input, entityId: null }))).toMatchObject({
      details: { reason: 'config_group_scope' },
    });
  });

  it('refuses points outside −50 to 50, zero points and an unreadable match at validation', async () => {
    for (const rule of [
      districtRule(51),
      districtRule(0),
      { factor: 'age_days', match: {}, points: 5 },
      { factor: 'district', match: { codes: ['x'] }, points: 5 },
    ]) {
      expect(
        await refusal(
          run(exec, setScoreRules, { entityId: 1, segment: null, opened: [], rules: [rule] }),
        ),
      ).toMatchObject({ code: 'validation_failed' });
    }
  });

  it('rescores the open leads of its scope in the same change, and back when the rules are cleared', async () => {
    const leads = [await lead(), await lead(), await lead()];
    await asMigrator(
      (m) => m`update opportunities set state = 'won' where id = ${leads[2]?.id ?? ''}`,
    );
    for (const l of leads) expect((await scoreOf(l.id))?.score).toBe(50);

    const recorded = memoryAuditSink();
    const set = await asPrincipal(execOne, async (context) =>
      runCommand(
        setScoreRules,
        { context, audit: recorded, outbox },
        await opened({
          entityId: 1,
          segment: 'farmer_pumps',
          rules: [districtRule(20), districtRule(-5)],
        }),
      ),
    );
    // Any lead still scored by rules an earlier run removed is corrected too.
    expect(set).toMatchObject({ entityId: 1, segment: 'farmer_pumps' });
    expect(set.rescored).toBeGreaterThanOrEqual(2);
    expect(set.rules.map((r) => r.points)).toEqual([20, -5]);
    for (const l of leads.slice(0, 2)) {
      expect(await scoreOf(l.id)).toMatchObject({
        score: 65,
        by: execOne.id,
        reasons: [
          { factor: 'district', points: 20, labelKey: 'leads.score.reasons.district' },
          { factor: 'district', points: -5, labelKey: 'leads.score.reasons.district' },
        ],
      });
    }
    // A won lead is not in the queue and keeps its score.
    expect((await scoreOf(leads[2]?.id ?? ''))?.score).toBe(50);
    // Two rules added, and at least one rescoring batch recorded: the scope may hold more than
    // one batch of other suites' open leads (`RESCORE_BATCH`), so the batches are counted by
    // their rows, which add up to the leads rescored.
    const kinds = recorded.records.map((r) => r.aggregateType);
    expect(kinds.filter((k) => k === 'lead_score_rule')).toHaveLength(2);
    const batches = recorded.records.filter((r) => r.aggregateType === 'lead_score_batch');
    expect(batches.length).toBeGreaterThanOrEqual(1);
    expect(batches.length + 2).toBe(kinds.length);
    const rows = batches.map((b) => (b.after as { rows: number }).rows);
    expect(rows.reduce((sum, n) => sum + n, 0)).toBe(set.rescored);

    const again = await run(
      execOne,
      setScoreRules,
      await opened({
        entityId: 1,
        segment: 'farmer_pumps',
        rules: [districtRule(20), districtRule(-5)],
      }),
    );
    expect(again).toMatchObject({ rescored: 0 });

    const cleared = await run(
      execOne,
      setScoreRules,
      await opened({
        entityId: 1,
        segment: 'farmer_pumps',
        rules: [],
      }),
    );
    // Only this run's two leads carry its district's points, whatever else the scope holds.
    expect(cleared).toMatchObject({ rules: [] });
    expect((cleared as { rescored: number }).rescored).toBeGreaterThanOrEqual(2);
    for (const l of leads.slice(0, 2)) {
      expect(await scoreOf(l.id)).toMatchObject({ score: 50, reasons: [] });
    }
  });

  it('treats a rule saved again with its keys in another order as unchanged', async () => {
    const scope = { entityId: 1, segment: 'residential_rooftop' as const };
    const sized = (match: Record<string, unknown>) => ({ factor: 'system_size', match, points: 5 });
    const first = (await run(
      execOne,
      setScoreRules,
      await opened({
        ...scope,
        rules: [sized({ unit: 'kw', min: 3, max: 10 })],
      }),
    )) as { rules: { id: string }[] };
    const recorded = memoryAuditSink();
    const again = await asPrincipal(execOne, async (context) =>
      runCommand(
        setScoreRules,
        { context, audit: recorded, outbox },
        await opened({ ...scope, rules: [sized({ max: 10, min: 3, unit: 'kw' })] }),
      ),
    );
    expect(again.rules.map((r) => r.id)).toEqual(first.rules.map((r) => r.id));
    expect(again.rescored).toBe(0);
    // Only the call itself is recorded; no rule changed.
    expect(recorded.records.filter((r) => r.aggregateType !== null)).toEqual([]);
    await run(execOne, setScoreRules, await opened({ ...scope, rules: [] }));
  });

  it('keeps a group rule to a request acting for every company, and applies it in every company', async () => {
    const district = `Group ${DISTRICT}`;
    const l = await lead('farm', district);
    const set = await run(
      exec,
      setScoreRules,
      await opened({
        entityId: null,
        segment: null,
        rules: [districtRule(-20, district)],
      }),
    );
    expect((set as { rescored: number }).rescored).toBeGreaterThanOrEqual(1);
    expect((await scoreOf(l.id))?.score).toBe(30);
    await run(exec, setScoreRules, await opened({ entityId: null, segment: null, rules: [] }));
    expect((await scoreOf(l.id))?.score).toBe(50);
  });
});

describe('crm.lead.rescore', () => {
  it('scores one lead with the rules that apply to it now', async () => {
    const district = `Single ${DISTRICT}`;
    const l = await lead('farm', district);
    await asMigrator(
      (
        m,
      ) => m`insert into lead_score_rules (id, entity_id, segment, factor, match_json, points, position, created_by)
               values (${newId()}, 1, null, 'district', ${m.json({ districts: [district] })}, 15, 1, ${exec.id})`,
    );
    const recorded = memoryAuditSink();
    const done = await asPrincipal(caller, (context) =>
      runCommand(
        rescoreLead,
        { context, audit: recorded, outbox },
        { entityId: 1, opportunityId: l.id },
      ),
    );
    expect(done).toMatchObject({ opportunityId: l.id, score: 65 });
    expect(recorded.records).toEqual([
      expect.objectContaining({ before: { score: 50 }, after: { score: 65 } }),
    ]);
    // Nothing changed: no score is written.
    const quiet = memoryAuditSink();
    await asPrincipal(caller, (context) =>
      runCommand(
        rescoreLead,
        { context, audit: quiet, outbox },
        { entityId: 1, opportunityId: l.id },
      ),
    );
    // One row for the call, naming no changed lead.
    expect(quiet.records).toEqual([
      expect.objectContaining({ aggregateId: null, before: null, after: null }),
    ]);
    await asMigrator(
      (m) => m`update lead_score_rules set archived_at = now() where created_by = ${exec.id}`,
    );
  });

  it('shows on the lead who last changed its score: a person by name, or the overnight rescoring (CRM-06, ARCH-3)', async () => {
    const district = `Changer ${DISTRICT}`;
    const l = await lead('farm', district);
    const listed = async () =>
      (await asPrincipal(caller, (ctx) => listLeads(ctx, { limit: 200 }))).items.find(
        (item) => item.id === l.id,
      );
    expect((await listed())?.scoreChangedBy).toBeNull();

    await asMigrator(
      (
        m,
      ) => m`insert into lead_score_rules (id, entity_id, segment, factor, match_json, points, position, created_by)
               values (${newId()}, 1, null, 'district', ${m.json({ districts: [district] })}, 5, 1, ${exec.id})`,
    );
    await run(caller, rescoreLead, { entityId: 1, opportunityId: l.id });
    const [me] = await asMigrator(
      (m) =>
        m<{ name: string }[]>`select display_name as name from principals where id = ${caller.id}`,
    );
    expect((await listed())?.scoreChangedBy).toEqual({ kind: 'person', name: me?.name });

    await asMigrator(
      (m) => m`update opportunities set score_changed_by = ${SYSTEM_WORKERS_PRINCIPAL_ID}
                where id = ${l.id}`,
    );
    expect((await listed())?.scoreChangedBy).toEqual({ kind: 'overnight' });
    await asMigrator(
      (m) => m`update lead_score_rules set archived_at = now() where created_by = ${exec.id}`,
    );
  });

  it("is refused to a role without crm.lead.write, and does not reach another company's lead", async () => {
    const l = await lead();
    expect(
      await refusal(
        run(principalFor('accounts', [1]), rescoreLead, { entityId: 1, opportunityId: l.id }),
      ),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await refusal(run(gmTwo, rescoreLead, { entityId: 1, opportunityId: l.id })),
    ).toMatchObject({ code: 'forbidden' });
    expect(
      await refusal(run(gmTwo, rescoreLead, { entityId: 2, opportunityId: l.id })),
    ).toMatchObject({ code: 'not_found', details: { reason: 'lead_missing' } });
  });
});

describe('crm.lead.score_refresh', () => {
  /** The nightly worker's principal, scoped to one company as it runs. */
  const workers = (entityId: number): Principal => ({
    ...principalFor('system:workers', [entityId]),
    id: SYSTEM_WORKERS_PRINCIPAL_ID,
    kind: 'system',
  });

  /** Every batch of company 1, as the worker runs them; the audit rows it wrote. */
  async function sweep(principal: Principal) {
    const recorded = memoryAuditSink();
    let afterId: string | null = null;
    let rescored = 0;
    do {
      const batch = (await asPrincipal(principal, (context) =>
        runCommand(
          refreshLeadScores,
          { context, audit: recorded, outbox },
          { entityId: 1, afterId },
        ),
      )) as { rescored: number; nextAfterId: string | null };
      rescored += batch.rescored;
      afterId = batch.nextAfterId;
    } while (afterId !== null);
    return { rescored, audit: recorded.records };
  }

  /** Calls a definer of the rescoring as `principal`; its rows, or the error it raised. */
  function definer<T>(principal: Principal, query: SQL): Promise<T[] | Error> {
    return asPrincipal(
      principal,
      async ({ tx }) => (await tx.execute(query)) as unknown as T[],
    ).then(
      (rows) => rows,
      (e: unknown) => (e instanceof Error ? e : new Error(String(e))),
    );
  }

  /** Every row `app.lead_score_facts()` answers for `entityId`, page by page. */
  interface FactRow {
    lead_id: string;
    score_seen: string | null;
  }
  async function factRows(principal: Principal, entityId: number): Promise<FactRow[]> {
    const all: FactRow[] = [];
    let after: string | null = null;
    for (;;) {
      const rows: FactRow[] | Error = await definer<FactRow>(
        principal,
        sql`select lead_id, score_seen
              from app.lead_score_facts(${entityId}::smallint, ${after}::uuid, 1000)`,
      );
      if (rows instanceof Error) throw rows;
      all.push(...rows);
      if (rows.length < 1000) return all;
      after = rows.at(-1)?.lead_id ?? null;
    }
  }

  const factIds = async (principal: Principal, entityId: number) =>
    (await factRows(principal, entityId)).map((r) => r.lead_id);

  async function stampsOf(id: string) {
    const [row] = await asMigrator(
      (m) => m<{ updatedAt: string; updatedBy: string | null; changedAt: string | null }[]>`
        select updated_at::text as "updatedAt", updated_by as "updatedBy",
               score_changed_at::text as "changedAt"
          from opportunities where id = ${id}`,
    );
    return row;
  }

  it('is refused to every principal without crm.score.refresh, people with crm.lead.write included, and outside the request', async () => {
    for (const principal of [caller, gm, execOne, exec, principalFor('agent:triage', [1])]) {
      expect(
        await refusal(run(principal, refreshLeadScores, { entityId: 1, afterId: null })),
      ).toMatchObject({ code: 'forbidden' });
    }
    expect(
      await refusal(run(workers(2), refreshLeadScores, { entityId: 1, afterId: null })),
    ).toMatchObject({ code: 'forbidden' });
  });

  it('runs as a worker that holds no crm permission, reads no customer note and runs no command kept for people (H1, ADR 0020)', async () => {
    expect(
      SYSTEM_MATRIX['system:workers'].filter(
        (g) =>
          g.key.startsWith('crm.') &&
          g.key !== 'crm.score.refresh' &&
          g.key !== 'crm.duplicates.scan' &&
          g.key !== 'crm.handover.run' &&
          g.key !== 'crm.retention.run' &&
          g.key !== 'crm.dnd.record' &&
          g.key !== 'crm.ingest.run',
      ),
    ).toEqual([]);
    const l = await lead();
    const note = {
      entityId: 1,
      accountId: l.accountId,
      opportunityId: l.id,
      body: 'Wants a call after the harvest',
    };
    await run(caller, addNote, note);
    const notes = (principal: Principal) =>
      asPrincipal(principal, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select count(*)::int as n from activities
               where type = 'note' and opportunity_id = ${l.id}`,
        )) as unknown as { n: number }[];
        return rows[0]?.n;
      });
    expect(await notes(caller)).toBe(1);
    expect(await notes(workers(1))).toBe(0);
    expect(await refusal(run(workers(1), addNote, note))).toMatchObject({ code: 'forbidden' });
  });

  it('opens its definers only to a holder of crm.score.refresh (H1)', async () => {
    const l = await lead();
    const scores = JSON.stringify([{ id: l.id, score: 99, reasons: [], seen: null }]);
    for (const principal of [caller, gm, exec, principalFor('agent:triage', [1])]) {
      const facts = await definer(
        principal,
        sql`select * from app.lead_score_facts(1::smallint, null::uuid, 10)`,
      );
      expect(facts).toBeInstanceOf(Error);
      const write = await definer(
        principal,
        sql`select app.write_lead_scores(1::smallint, ${scores}::jsonb)`,
      );
      expect(write).toBeInstanceOf(Error);
    }
    expect(await scoreOf(l.id)).toMatchObject({ score: 50 });
  });

  it("keeps each definer to the one company it is asked for, in the request's companies (H1)", async () => {
    const own = await lead();
    const theirs = (await run(gmTwo, createLead, {
      entityId: 2,
      pipelineKey: 'farmer_pumps',
      contact: { name: 'Scoring customer', phone: phone() },
      account: { type: 'farm' },
    })) as { id: string };
    // Asked for a company outside the request, both refuse.
    expect(
      await definer(
        workers(1),
        sql`select * from app.lead_score_facts(2::smallint, null::uuid, 10)`,
      ),
    ).toBeInstanceOf(Error);
    expect(
      await definer(workers(1), sql`select app.write_lead_scores(2::smallint, '[]'::jsonb)`),
    ).toBeInstanceOf(Error);
    // Company 1's facts hold its own open lead and never company 2's.
    const ids = await factIds(workers(1), 1);
    expect(ids).toContain(own.id);
    expect(ids).not.toContain(theirs.id);
    expect(await factIds(workers(2), 2)).toContain(theirs.id);
    // A score for company 2's lead sent with company 1 is written nowhere.
    const sent = JSON.stringify([{ id: theirs.id, score: 99, reasons: [], seen: null }]);
    expect(
      await definer<{ written: number }>(
        workers(1),
        sql`select app.write_lead_scores(1::smallint, ${sent}::jsonb) as written`,
      ),
    ).toEqual([{ written: 0 }]);
    expect(await scoreOf(theirs.id)).toMatchObject({ score: 50, by: null });
  });

  it('leaves a lead whose score changed after it was read, and never touches its last change (L3, M2)', async () => {
    const l = await lead();
    /** When the lead's score last changed, as a batch reads it now. */
    const seen = async () => {
      const row = (await factRows(workers(1), 1)).find((r) => r.lead_id === l.id);
      if (row === undefined) throw new Error('the lead is not among the facts');
      return row.score_seen;
    };
    const write = async (since: string | null) => {
      const scores = JSON.stringify([{ id: l.id, score: 99, reasons: [], seen: since }]);
      const rows = await definer<{ written: number }>(
        workers(1),
        sql`select app.write_lead_scores(1::smallint, ${scores}::jsonb) as written`,
      );
      if (rows instanceof Error) throw rows;
      return rows[0]?.written;
    };

    const read = await seen();
    // A rule change rescores the lead after the batch read it, and commits first.
    await asMigrator(
      (m) => m`update opportunities set score = 61, score_changed_at = clock_timestamp()
                where id = ${l.id}`,
    );
    expect(await write(read)).toBe(0);
    expect(await scoreOf(l.id)).toMatchObject({ score: 61 });

    // Read again, the batch writes the score, and the lead keeps its last change and who made it.
    const before = await stampsOf(l.id);
    expect(await write(await seen())).toBe(1);
    const after = await stampsOf(l.id);
    expect(await scoreOf(l.id)).toMatchObject({ score: 99, by: SYSTEM_WORKERS_PRINCIPAL_ID });
    expect(after).toMatchObject({ updatedAt: before?.updatedAt, updatedBy: before?.updatedBy });
    expect(after?.changedAt).not.toBe(before?.changedAt);
  });

  it('catches up a lead whose district changed and one that aged past a rule (M1, M2)', async () => {
    const district = `Nightly ${DISTRICT}`;
    const moved = await lead('farm', 'Somewhere else');
    const old = await lead('farm', `Old ${DISTRICT}`);
    // Ten years and a day old: the only lead of company 1 an age rule of ten years reaches.
    await asMigrator(
      (m) =>
        m`update opportunities set created_at = now() - interval '3651 days' where id = ${old.id}`,
    );
    await asMigrator(async (m) => {
      await m`insert into lead_score_rules (id, entity_id, segment, factor, match_json, points, position, created_by)
              values (${newId()}, 1, null, 'district', ${m.json({ districts: [district] })}, 20, 1, ${exec.id}),
                     (${newId()}, 1, null, 'age_days', ${m.json({ minDays: 3650 })}, -30, 2, ${exec.id})`;
      // The site's district is recorded after the lead was scored.
      await m`update customer_sites set district = ${district}
               where id = (select site_id from opportunities where id = ${moved.id})`;
    });
    try {
      expect(await scoreOf(moved.id)).toMatchObject({ score: 50 });
      const stamped = await stampsOf(moved.id);
      const first = await sweep(workers(1));
      expect(await scoreOf(moved.id)).toMatchObject({ score: 70, by: SYSTEM_WORKERS_PRINCIPAL_ID });
      expect(await scoreOf(old.id)).toMatchObject({ score: 20, by: SYSTEM_WORKERS_PRINCIPAL_ID });
      // The night's new score leaves the lead's last change where the grid sorts it (M2).
      expect(await stampsOf(moved.id)).toMatchObject({
        updatedAt: stamped?.updatedAt,
        updatedBy: stamped?.updatedBy,
      });
      expect(first.rescored).toBeGreaterThanOrEqual(2);
      // One row for each batch that changed a lead, counting them.
      const rows = first.audit.filter((r) => r.after !== null);
      expect(rows).not.toHaveLength(0);
      expect(rows.every((r) => r.aggregateType === 'lead_score_batch')).toBe(true);
      // Nothing moved since: the next night writes nothing.
      const again = await sweep(workers(1));
      expect(again.rescored).toBe(0);
      // Not even an audit row for a batch that changed nothing (audit 2026-10, DATA-6).
      expect(again.audit).toEqual([]);
    } finally {
      await asMigrator(
        (m) => m`update lead_score_rules set archived_at = now() where created_by = ${exec.id}`,
      );
      await sweep(workers(1));
    }
  });
});

describe('crm.referral_partner.set', () => {
  it('gives a referral-partner customer its code, unique whatever its case', async () => {
    const { accountId } = await lead('referral_partner');
    partners.push(accountId);
    const code = `R${RUN.slice(0, 7)}`.toUpperCase();
    const recorded = memoryAuditSink();
    const done = await asPrincipal(execOne, (context) =>
      runCommand(
        setReferralPartner,
        { context, audit: recorded, outbox },
        { accountId, opened: null, code: code.toLowerCase(), isActive: true },
      ),
    );
    expect(done).toEqual({ accountId, code, isActive: true });
    // The partner is a customer of company 1 only, so its row carries that company.
    expect(recorded.records[0]).toMatchObject({
      aggregateType: 'referral_partner',
      entityId: 1,
      before: null,
      after: { code, codeActive: true },
    });

    const other = await lead('referral_partner');
    partners.push(other.accountId);
    expect(
      await refusal(
        run(execOne, setReferralPartner, {
          accountId: other.accountId,
          opened: null,
          code: code.toLowerCase(),
          isActive: true,
        }),
      ),
    ).toMatchObject({ code: 'conflict', details: { reason: 'referral_code_taken' } });
  });

  it('is set only by an Executive, for a referral-partner customer of a company in the request', async () => {
    const farm = await lead();
    expect(
      await refusal(
        run(execOne, setReferralPartner, {
          accountId: farm.accountId,
          opened: null,
          code: 'FARM1234',
          isActive: true,
        }),
      ),
    ).toMatchObject({ details: { reason: 'referral_account_type' } });
    const partner = await lead('referral_partner');
    partners.push(partner.accountId);
    for (const refused of [caller, gm]) {
      expect(
        await refusal(
          run(refused, setReferralPartner, {
            accountId: partner.accountId,
            opened: null,
            code: 'OWN12345',
            isActive: true,
          }),
        ),
      ).toMatchObject({ code: 'forbidden' });
    }
    expect(
      await refusal(
        run(execTwo, setReferralPartner, {
          accountId: partner.accountId,
          opened: null,
          code: 'TWO12345',
          isActive: true,
        }),
      ),
    ).toMatchObject({ code: 'not_found', details: { reason: 'account_missing' } });
  });
});

describe('crm.referral_partner.create', () => {
  it('makes a referral-partner customer of one company with no lead, and its code', async () => {
    const number = phone();
    const code = `N${RUN.slice(0, 7)}`.toUpperCase();
    const recorded = memoryAuditSink();
    const made = await asPrincipal(execOne, (context) =>
      runCommand(
        createReferralPartner,
        { context, audit: recorded, outbox },
        {
          entityId: 1,
          name: 'Kisan Sewa Kendra',
          phone: number,
          businessName: 'Kisan Sewa Kendra Nashik',
          code: code.toLowerCase(),
        },
      ),
    );
    partners.push(made.accountId);
    expect(made).toMatchObject({ name: 'Kisan Sewa Kendra Nashik', code, isActive: true });
    const [row] = await asMigrator(
      (m) => m<{ type: string; leads: number; companies: number[]; owner: string; e164: string }[]>`
        select a.type,
               (select count(*)::int from opportunities o where o.account_id = a.id) as leads,
               (select array_agg(ae.entity_id::int) from account_entities ae where ae.account_id = a.id) as companies,
               (select ae.owner_id::text from account_entities ae where ae.account_id = a.id) as owner,
               (select cp.e164 from account_contacts ac join contact_phones cp on cp.contact_id = ac.contact_id
                 where ac.account_id = a.id) as e164
          from accounts a where a.id = ${made.accountId}`,
    );
    expect(row).toMatchObject({
      type: 'referral_partner',
      leads: 0,
      companies: [1],
      owner: execOne.id,
    });
    expect(row?.e164.endsWith(number.slice(-10))).toBe(true);
    expect(recorded.records.map((r) => r.aggregateType).sort()).toEqual([
      'account',
      'referral_partner',
    ]);

    // The partner is on the settings page's list with its code.
    const listed = await asPrincipal(execOne, (context) => listCodedReferralPartners(context));
    expect(listed.map((p) => p.accountId)).toContain(made.accountId);

    // A number that is already a customer's is refused, and nothing is made.
    expect(
      await refusal(
        run(execOne, createReferralPartner, { entityId: 1, name: 'Same number', phone: number }),
      ),
    ).toMatchObject({
      code: 'validation_failed',
      details: { reason: 'referral_partner_phone_known' },
    });
  });

  it('makes a partner with no code, which the code dialog gives one later', async () => {
    const made = (await run(execOne, createReferralPartner, {
      entityId: 1,
      name: 'Seva Sahayak',
      phone: phone(),
    })) as { accountId: string; name: string; code: string | null; isActive: boolean };
    partners.push(made.accountId);
    expect(made).toMatchObject({ name: 'Seva Sahayak', code: null, isActive: false });
  });

  it('leaves one customer per number when two partners are saved with it at once', async () => {
    const number = phone();
    const outcomes = await Promise.allSettled([
      run(execOne, createReferralPartner, { entityId: 1, name: 'First at once', phone: number }),
      run(execOne, createReferralPartner, { entityId: 1, name: 'Second at once', phone: number }),
    ]);
    const made = outcomes.flatMap((o) =>
      o.status === 'fulfilled' ? [(o.value as { accountId: string }).accountId] : [],
    );
    partners.push(...made);
    expect(made).toHaveLength(1);
    const refused = outcomes.find((o) => o.status === 'rejected');
    expect(refused?.status === 'rejected' ? refused.reason : undefined).toMatchObject({
      details: { reason: 'referral_partner_phone_known' },
    });
    const customers = await asMigrator(
      (m) => m`select distinct ac.account_id from contact_phones cp
                 join account_contacts ac on ac.contact_id = cp.contact_id
                where cp.e164 like ${'%' + number.slice(-10)}`,
    );
    expect(customers).toHaveLength(1);
  });

  it('takes a number left only on an archived contact', async () => {
    const number = phone();
    const first = (await run(execOne, createReferralPartner, {
      entityId: 1,
      name: 'Archived contact',
      phone: number,
    })) as { accountId: string };
    partners.push(first.accountId);
    await asMigrator(
      (m) => m`update contacts set archived_at = now()
                where id in (select contact_id from account_contacts where account_id = ${first.accountId})`,
    );
    const second = (await run(execOne, createReferralPartner, {
      entityId: 1,
      name: 'Live contact',
      phone: number,
    })) as { accountId: string };
    partners.push(second.accountId);
    expect(second.accountId).not.toBe(first.accountId);
  });

  it('is refused to anyone but an Executive, to an agent, and for a company outside the request', async () => {
    const input = { entityId: 1, name: 'Refused partner', phone: phone() };
    for (const refused of [caller, gm]) {
      expect(await refusal(run(refused, createReferralPartner, input))).toMatchObject({
        code: 'forbidden',
      });
    }
    expect(
      await refusal(run(principalFor('agent:triage', [1]), createReferralPartner, input)),
    ).toMatchObject({ code: 'forbidden' });
    expect(await refusal(run(execTwo, createReferralPartner, input))).toMatchObject({
      code: 'forbidden',
    });
    const none = await asMigrator(
      (m) => m`select 1 from contact_phones where e164 like ${'%' + input.phone.slice(-10)}`,
    );
    expect(none).toHaveLength(0);
  });
});

describe('crm.lead.create with a referral code and score rules', () => {
  /** A lead made through the command, with its score and its partner as stored. */
  async function attributed(principal: Principal, input: unknown) {
    const recorded = memoryAuditSink();
    const created = (await asPrincipal(principal, (context) =>
      runCommand(createLead, { context, audit: recorded, outbox }, input),
    )) as { id: string; score: number; scoreReasons: unknown[] };
    const stored = await scoreOf(created.id);
    return { ...created, partner: stored?.partner ?? null, audit: recorded.records };
  }

  async function partnerWithCode(isActive = true): Promise<string> {
    const { accountId } = await lead('referral_partner');
    partners.push(accountId);
    const code = `A${testTag(7)}`.toUpperCase();
    await run(execOne, setReferralPartner, { accountId, opened: null, code, isActive });
    return code;
  }

  const leadInput = (referralCode?: string) => ({
    entityId: 1,
    pipelineKey: 'farmer_pumps',
    contact: { name: 'Referred customer', phone: phone() },
    account: { type: 'farm' },
    ...(referralCode === undefined ? {} : { referralCode }),
  });

  it('credits the lead to the partner a code names, whatever its case', async () => {
    const code = await partnerWithCode();
    const done = await attributed(caller, leadInput(code.toLowerCase()));
    expect(done.partner).toBe(partners.at(-1));
    // The lead's creation row records the partner and the score.
    expect(done.audit).toHaveLength(1);
    expect(done.audit[0]).toMatchObject({
      aggregateType: 'opportunity',
      aggregateId: done.id,
      after: { referralPartnerId: partners.at(-1), score: 50 },
    });
  });

  it('refuses the whole lead for a code no active partner has', async () => {
    const inactive = await partnerWithCode(false);
    for (const code of ['ZZZZ9999', inactive]) {
      const input = leadInput(code);
      expect(await refusal(attributed(caller, input))).toMatchObject({
        code: 'validation_failed',
        details: { reason: 'referral_code_unknown' },
      });
      const leftover = await asMigrator(
        (m) => m<{ n: number }[]>`select count(*)::int as n from contact_phones
                                    where e164 = ${`+91${input.contact.phone}`}`,
      );
      expect(leftover[0]?.n).toBe(0);
    }
  });

  it('scores a new lead with the rules of its company, and leaves it at the base with none', async () => {
    const plain = await attributed(caller, leadInput());
    expect(plain.score).toBe(50);
    expect(plain.partner).toBeNull();
    expect(await scoreOf(plain.id)).toMatchObject({ score: 50, reasons: [], by: null });

    await asMigrator(
      (
        m,
      ) => m`insert into lead_score_rules (id, entity_id, segment, factor, match_json, points, position, created_by)
               values (${newId()}, 1, 'farmer_pumps', 'source', ${m.json({ sourceCodes: ['walk_in'] })}, 25, 1, ${execOne.id})`,
    );
    try {
      const walkIn = await attributed(caller, { ...leadInput(), sourceCode: 'walk_in' });
      expect(walkIn.score).toBe(75);
      expect(walkIn.scoreReasons).toEqual([
        expect.objectContaining({ factor: 'source', points: 25 }),
      ]);
      expect(walkIn.audit).toHaveLength(1);
      expect(walkIn.audit[0]).toMatchObject({ after: { score: 75 } });
      expect(await scoreOf(walkIn.id)).toMatchObject({ score: 75, by: caller.id });
    } finally {
      await asMigrator(
        (m) => m`update lead_score_rules set archived_at = now() where created_by = ${execOne.id}`,
      );
    }
  });

  it('refuses a code whose partner is not a live customer of the company of the lead', async () => {
    const code = await partnerWithCode();
    const partner = partners.at(-1) ?? '';
    const callerTwo = await createTestPrincipal('tele_caller_cc', [2]);
    expect(await refusal(attributed(callerTwo, { ...leadInput(code), entityId: 2 }))).toMatchObject(
      { details: { reason: 'referral_code_unknown' } },
    );
    await asMigrator((m) => m`update accounts set archived_at = now() where id = ${partner}`);
    try {
      expect(await refusal(attributed(caller, leadInput(code)))).toMatchObject({
        details: { reason: 'referral_code_unknown' },
      });
    } finally {
      await asMigrator((m) => m`update accounts set archived_at = null where id = ${partner}`);
    }
  });

  it('resolves codes only for a caller who may write leads, in a company of the request', async () => {
    const answer = (principal: Principal, entityId: number) =>
      refusal(
        asPrincipal(principal, ({ tx }) =>
          tx.execute(sql`select app.referral_partner_for_code('ABCD1234', ${entityId}::smallint)`),
        ),
      );
    expect(await answer(principalFor('accounts', [1]), 1)).toBeInstanceOf(Error);
    expect(await answer(caller, 2)).toBeInstanceOf(Error);
    expect(await answer(caller, 1)).toBeUndefined();
  });
});

describe('crm.commission_rule.set', () => {
  it('is refused to a GM, and to an Executive acting for one company', async () => {
    const input = {
      partnerId: null,
      basis: 'fixed',
      amount: '500.00',
      effectiveFrom: '2091-04-01',
    };
    expect(await refusal(run(gm, setCommissionRule, input))).toMatchObject({ code: 'forbidden' });
    expect(await refusal(run(execOne, setCommissionRule, input))).toMatchObject({
      details: { reason: 'config_group_scope' },
    });
  });

  it('sets a rule from a date, ending the open one before it, and refuses an overlap', async () => {
    const { accountId } = await lead('referral_partner');
    partners.push(accountId);
    await run(execOne, setReferralPartner, {
      accountId,
      opened: null,
      code: `C${testTag(7)}`.toUpperCase(),
      isActive: true,
    });
    const first = (await run(exec, setCommissionRule, {
      partnerId: accountId,
      basis: 'percent',
      amount: '2.50',
      effectiveFrom: '2091-04-01',
    })) as { id: string };
    const second = await run(exec, setCommissionRule, {
      partnerId: accountId,
      basis: 'per_kw',
      amount: '750.00',
      effectiveFrom: '2092-04-01',
    });
    expect(second).toMatchObject({
      partnerId: accountId,
      basis: 'per_kw',
      amount: '750.00',
      trigger: 'order_confirmed',
      lastDay: null,
    });
    const [closed] = await asMigrator(
      (m) =>
        m<
          { to: string }[]
        >`select effective_to::text as to from commission_rules where id = ${first.id}`,
    );
    expect(closed?.to).toBe('2092-04-01');
    expect(
      await refusal(
        run(exec, setCommissionRule, {
          partnerId: accountId,
          basis: 'fixed',
          amount: '100.00',
          effectiveFrom: '2091-06-01',
          lastDay: '2091-08-31',
        }),
      ),
    ).toMatchObject({ code: 'validation_failed', details: { reason: 'commission_rule_overlap' } });
    expect(
      await refusal(
        run(exec, setCommissionRule, {
          partnerId: newId(),
          basis: 'fixed',
          amount: '100.00',
          effectiveFrom: '2091-04-01',
        }),
      ),
    ).toMatchObject({ details: { reason: 'commission_partner_missing' } });
    expect(
      await refusal(
        run(exec, setCommissionRule, {
          partnerId: null,
          basis: 'percent',
          amount: '101.00',
          effectiveFrom: '2091-04-01',
        }),
      ),
    ).toMatchObject({ code: 'validation_failed' });
  });

  it('is typed and read by its last day, and no day has two rules', async () => {
    const { accountId } = await lead('referral_partner');
    partners.push(accountId);
    await run(execOne, setReferralPartner, {
      accountId,
      opened: null,
      code: `D${testTag(7)}`.toUpperCase(),
      isActive: true,
    });
    const ruleFor = (effectiveFrom: string, lastDay?: string) =>
      run(exec, setCommissionRule, {
        partnerId: accountId,
        basis: 'fixed',
        amount: '100.00',
        effectiveFrom,
        ...(lastDay === undefined ? {} : { lastDay }),
      });
    expect(await ruleFor('2091-04-01', '2091-04-30')).toMatchObject({ lastDay: '2091-04-30' });
    // Its last day is its own; the next rule may start the day after, and for that day alone.
    const overlap = { details: { reason: 'commission_rule_overlap' } };
    expect(await refusal(ruleFor('2091-04-30'))).toMatchObject(overlap);
    expect(await ruleFor('2091-05-01', '2091-05-01')).toMatchObject({ lastDay: '2091-05-01' });
    expect(await refusal(ruleFor('2091-06-02', '2091-06-01'))).toMatchObject({
      code: 'validation_failed',
    });
    // One that goes on counts for the last time on the day before the one that follows.
    await ruleFor('2091-05-02');
    await ruleFor('2091-07-01');
    const rows = await asPrincipal(exec, (ctx) => listCommissionRules(ctx));
    expect(
      rows
        .filter((r) => r.partnerId === accountId)
        .map((r) => [r.effectiveFrom, r.lastDay])
        .sort(),
    ).toEqual([
      ['2091-04-01', '2091-04-30'],
      ['2091-05-01', '2091-05-01'],
      ['2091-05-02', '2091-06-30'],
      ['2091-07-01', null],
    ]);
  });

  it('ends the rule the page showed, not one a colleague set since (AGENTS.md §5)', async () => {
    const { accountId } = await lead('referral_partner');
    partners.push(accountId);
    await run(execOne, setReferralPartner, {
      accountId,
      opened: null,
      code: `C${testTag(7)}`.toUpperCase(),
      isActive: true,
    });
    const other = await createTestPrincipal('executive', [1, 2, 3, 4]);
    const rule = (amount: string, effectiveFrom: string) => ({
      partnerId: accountId,
      basis: 'percent' as const,
      amount,
      effectiveFrom,
    });
    const going = (amount: string, effectiveFrom: string) => ({
      openRule: { basis: 'percent', amount, effectiveFrom },
    });
    await run(exec, setCommissionRule, rule('2.00', '2091-04-01'));
    const { told, answer } = await expectHeldToPage({
      reader: exec,
      page: async (ctx) => {
        const rows = await listCommissionRules(ctx);
        const open = rows.find((r) => r.partnerId === accountId && r.lastDay === null);
        if (!open) return { openRule: null };
        const { basis, amount, effectiveFrom } = open;
        return { openRule: { basis, amount, effectiveFrom } };
      },
      first: {
        by: other,
        command: setCommissionRule,
        input: { ...rule('3.00', '2092-04-01'), seen: going('2.00', '2091-04-01') },
      },
      second: {
        by: other,
        command: setCommissionRule,
        input: { ...rule('4.00', '2093-04-01'), seen: going('3.00', '2092-04-01') },
      },
      press: (seen) =>
        executeCommand(exec, {}, setCommissionRule, { ...rule('5.00', '2094-04-01'), seen }),
      record: () =>
        asMigrator(
          (m) => m`select * from commission_rules where partner_id = ${accountId} order by id`,
        ),
    });
    expect(told).toMatchObject({
      changed: ['openRule'],
      by: { kind: 'person' },
      now: { openRule: { basis: 'percent', amount: '3.00', effectiveFrom: '2092-04-01' } },
    });
    expect(answer).toMatchObject({ amount: '5.00', lastDay: null });
  });

  it('is read by those who set rules or pay commission, and by no one else', async () => {
    const count = (principal: Principal) =>
      asPrincipal(principal, async ({ tx }) => {
        const rows = (await tx.execute(
          sql`select count(*)::int as n from commission_rules`,
        )) as unknown as { n: number }[];
        return rows[0]?.n ?? 0;
      });
    expect(await count(exec)).toBeGreaterThan(0);
    expect(await count(principalFor('accounts', [1]))).toBeGreaterThan(0);
    expect(await count(principalFor('tele_caller_lc', [1]))).toBe(0);
    expect(await count(gm)).toBe(0);
    expect(await count(caller)).toBe(0);
    expect(await count(principalFor('agent:triage', [1]))).toBe(0);
  });
});

describe('the referral partners and commission rules of the settings page', () => {
  it('lists the referral-partner customers by name with their codes, a page at a time', async () => {
    const coded = await lead('referral_partner');
    partners.push(coded.accountId);
    const code = `L${testTag(7)}`.toUpperCase();
    await run(execOne, setReferralPartner, {
      accountId: coded.accountId,
      opened: null,
      code,
      isActive: false,
    });
    const bare = await lead('referral_partner');
    partners.push(bare.accountId);
    const farm = await lead('farm');

    const all = async (principal: Principal) => {
      const rows: { accountId: string; code: string | null; isActive: boolean }[] = [];
      let cursor: { name: string; id: string } | null = null;
      do {
        const page = await asPrincipal(principal, (ctx) => listReferralPartners(ctx, { cursor }));
        rows.push(...page.partners);
        cursor = page.nextCursor;
      } while (cursor !== null);
      return rows;
    };
    const seen = await all(execOne);
    expect(seen.find((r) => r.accountId === coded.accountId)).toMatchObject({
      code,
      isActive: false,
    });
    expect(seen.find((r) => r.accountId === bare.accountId)).toMatchObject({
      code: null,
      isActive: false,
    });
    // A farm customer is never listed; the order is by name, then id, with no repeats.
    expect(seen.some((r) => r.accountId === farm.accountId)).toBe(false);
    expect(new Set(seen.map((r) => r.accountId)).size).toBe(seen.length);
    // The database's own order of names (its collation), then ids.
    const ordered = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from accounts where id = any(${seen.map((r) => r.accountId)}::uuid[])
         order by name, id`,
    );
    expect(seen.map((r) => r.accountId)).toEqual(ordered.map((r) => r.id));
    // An Executive of another company does not see these customers at all.
    const other = await all(execTwo);
    expect(other.some((r) => r.accountId === coded.accountId)).toBe(false);

    // The commission form offers every coded partner, whatever page the list has shown (L5).
    const offered = await asPrincipal(execOne, (ctx) => listCodedReferralPartners(ctx));
    expect(offered.find((r) => r.accountId === coded.accountId)).toMatchObject({ code });
    expect(offered.some((r) => r.accountId === bare.accountId)).toBe(false);
    expect(offered.some((r) => r.accountId === farm.accountId)).toBe(false);
    expect(offered.every((r) => r.code !== null)).toBe(true);
    const offeredOrder = await asMigrator(
      (m) => m<{ id: string }[]>`
        select id from accounts where id = any(${offered.map((r) => r.accountId)}::uuid[])
         order by name, id`,
    );
    expect(offered.map((r) => r.accountId)).toEqual(offeredOrder.map((r) => r.id));
    const offeredElsewhere = await asPrincipal(execTwo, (ctx) => listCodedReferralPartners(ctx));
    expect(offeredElsewhere.some((r) => r.accountId === coded.accountId)).toBe(false);
  });

  it('lists the live commission rules to those who may read them, the default first', async () => {
    const asExec = await asPrincipal(exec, (ctx) => listCommissionRules(ctx));
    expect(asExec.length).toBeGreaterThan(0);
    const defaults = asExec.filter((r) => r.partnerId === null);
    expect(asExec.slice(0, defaults.length)).toEqual(defaults);
    expect(asExec.filter((r) => r.partnerId !== null).every((r) => r.partnerName !== null)).toBe(
      true,
    );
    const asAccounts = await asPrincipal(principalFor('accounts', [1]), (ctx) =>
      listCommissionRules(ctx),
    );
    expect(asAccounts.map((r) => r.id).sort()).toEqual(asExec.map((r) => r.id).sort());
    expect(await asPrincipal(caller, (ctx) => listCommissionRules(ctx))).toEqual([]);
  });
});
