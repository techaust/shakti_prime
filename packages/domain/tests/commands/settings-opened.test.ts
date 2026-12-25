import type {
  ChangedMeanwhile,
  ChecklistDto,
  DispositionListDto,
  DocumentRequirementDto,
  IngestSourceDto,
  Principal,
  ProjectTemplateDto,
  ScoreRuleListDto,
} from '@shakti/contracts';
import {
  DOCUMENT_STEP_KEYS,
  DomainError,
  newId,
  SYSTEM_WORKERS_PRINCIPAL_ID,
} from '@shakti/contracts';
import {
  asMigrator,
  asPrincipal,
  closeDb,
  createTestUser,
  principalFor,
  testTag,
} from '@shakti/db/testing';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { databaseAuditSink as audit } from '../../src/audit/sink';
import { lastChangers } from '../../src/command/changed-meanwhile';
import type { CommandContext } from '../../src/command/context';
import type { AnyCommand } from '../../src/command/define-command';
import { runCommand } from '../../src/command/run-command';
import { setIngestSource } from '../../src/commands/crm/ingest-sources';
import { setReferralPartner } from '../../src/commands/crm/referrals';
import { setScoreRules } from '../../src/commands/crm/score-rules';
import { setDispositions } from '../../src/commands/crm/set-dispositions';
import { setDocumentRequirement } from '../../src/commands/documents/requirements';
import { publishProjectTemplate } from '../../src/commands/projects/publish-template';
import { publishChecklist } from '../../src/commands/projects/qc-checklist';
import { databaseOutboxSink as outbox } from '../../src/outbox/sink';
import { openedVersion } from '../fixtures/opened';
import { heldCommand, meets } from '../held-command';

// What a person read is what is saved (docs/runs/phase7/vs-settings-work.md, the review's findings
// 1, 13 and 14): a form or a move sends what it was opened on, and is refused when another person
// changed that meanwhile, with who changed what and nothing written. Every test works in company 4
// on lists no other suite uses, and leaves them as they were.

const E = 4;
const SCOPE = { entityId: E, segment: 'commercial_epc' as const };
const ME = 'The Executive';
const OTHER = 'The other Executive';
const THIRD = 'The third Executive';

let me: Principal;
let other: Principal;
let third: Principal;

beforeAll(async () => {
  me = await personIn([1, 2, 3, 4], ME);
  other = await personIn([1, 2, 3, 4], OTHER);
  third = await personIn([1, 2, 3, 4], THIRD);
});

/** An Executive with an account and a role in each of these companies, acting in all of them. */
async function personIn(entityIds: number[], name: string): Promise<Principal> {
  const roles = entityIds.map((entityId) => ({ entityId, roleKey: 'executive' as const }));
  const { id } = await createTestUser(roles, { name });
  return principalFor('executive', entityIds, { id });
}

const mine = () => [me.id, other.id, third.id];

async function clean(): Promise<void> {
  await asMigrator((m) =>
    m.begin(async (tx) => {
      // The published versions are append-only for everybody else.
      await tx`set local session_replication_role = replica`;
      await tx`delete from call_dispositions where created_by = any(${mine()}::uuid[])`;
      await tx`delete from lead_score_rules where created_by = any(${mine()}::uuid[])`;
      await tx`delete from project_flow_templates where published_by = any(${mine()}::uuid[])`;
      await tx`delete from checklists where published_by = any(${mine()}::uuid[])`;
      await tx`delete from document_requirements where created_by = any(${mine()}::uuid[])`;
    }),
  );
}
beforeEach(clean);
afterAll(async () => {
  await clean();
  await closeDb();
});

function run<T>(principal: Principal, command: AnyCommand, input: unknown): Promise<T> {
  return asPrincipal(principal, (context) =>
    runCommand(command, { context, audit, outbox }, input),
  ) as Promise<T>;
}

/** The refusal of a save made from a page that is no longer true. */
async function refused(
  save: Promise<unknown>,
): Promise<{ reason: unknown; changed: ChangedMeanwhile }> {
  const error: unknown = await save.then(
    () => new Error('it was saved'),
    (e: unknown) => e,
  );
  if (!(error instanceof DomainError)) throw error;
  expect(error.code).toBe('conflict');
  const { reason, changed } = error.details as { reason: unknown; changed: ChangedMeanwhile };
  return { reason, changed };
}

const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe('crm.disposition.set', () => {
  const interested = { key: 1, label: 'Interested', nextAction: 'callback' };
  const later = { key: 2, label: 'Call later', nextAction: 'callback' };
  const wrong = { key: 3, label: 'Wrong number', nextAction: 'not_interested' };
  const save = (who: Principal, opened: readonly string[], dispositions: unknown[]) =>
    run<DispositionListDto>(who, setDispositions, { ...SCOPE, opened, dispositions });
  const live = () =>
    asMigrator(
      (m) => m<{ label: string; key: number }[]>`
        select label, key from call_dispositions
         where entity_id = ${E} and segment = ${SCOPE.segment} and archived_at is null
         order by position`,
    ).then((rows) => rows.map((r) => ({ ...r })));

  it('refuses a list another person changed, says who changed what, and writes nothing', async () => {
    const opened = ids((await save(me, [], [interested, later])).dispositions);
    await save(other, opened, [{ ...interested, nextAction: 'qualified' }, wrong]);
    const before = await live();
    expect(await refused(save(me, opened, [interested, later, { ...wrong, key: 4 }]))).toEqual({
      reason: 'dispositions_changed_meanwhile',
      changed: {
        by: [OTHER],
        self: false,
        things: [
          { how: 'changed', name: 'Interested' },
          { how: 'removed', name: 'Call later' },
          { how: 'added', name: 'Wrong number' },
        ],
      },
    });
    expect(await live()).toEqual(before);
  });

  it('refuses a list that another person only put in another order', async () => {
    const opened = ids((await save(me, [], [interested, later, wrong])).dispositions);
    await save(other, opened, [later, interested, wrong]);
    expect((await refused(save(me, opened, [interested]))).changed).toEqual({
      by: [OTHER],
      self: false,
      things: [{ how: 'order' }],
    });
  });

  it('names everybody who changed it, and the person’s own other page', async () => {
    const opened = ids((await save(me, [], [interested, later])).dispositions);
    const second = ids(
      (await save(other, opened, [{ ...interested, label: 'Keen' }, later])).dispositions,
    );
    const last = ids((await save(third, second, [{ ...interested, label: 'Keen' }])).dispositions);
    await save(me, last, [{ ...interested, label: 'Keen' }, wrong]);
    expect((await refused(save(me, opened, [later]))).changed).toMatchObject({
      by: [OTHER, THIRD],
      self: true,
    });
  });

  it('refuses a list from a page that showed none, and rows that are not the list’s', async () => {
    const { dispositions } = await save(other, [], [interested]);
    expect((await refused(save(me, [], [later]))).changed.things).toEqual([
      { how: 'added', name: 'Interested' },
    ]);
    const elsewhere = await run<DispositionListDto>(me, setDispositions, {
      entityId: 3,
      segment: SCOPE.segment,
      opened: [],
      dispositions: [later],
    });
    const mixed = [...ids(dispositions), ...ids(elsewhere.dispositions)];
    // Nothing of the other company's list is told.
    expect((await refused(save(me, mixed, [later]))).changed.things).toEqual([]);
  });

  it('takes a save when what another person changed was changed back', async () => {
    const opened = ids((await save(me, [], [interested])).dispositions);
    const moved = await save(other, opened, [{ ...interested, key: 5 }]);
    await save(other, ids(moved.dispositions), [interested]);
    await save(me, opened, [interested, later]);
    expect((await live()).map((d) => d.label)).toEqual(['Interested', 'Call later']);
  });

  it('two at the same moment: the second waits, then is told', async () => {
    const opened = ids((await save(me, [], [interested])).dispositions);
    const first = await heldCommand(other, setDispositions, {
      ...SCOPE,
      opened,
      dispositions: [interested, later],
    });
    const met = await meets(first, () => save(me, opened, [interested, wrong]));
    expect(met).toMatchObject({ waited: true, refused: 'dispositions_changed_meanwhile' });
    expect((await live()).map((d) => d.label)).toEqual(['Interested', 'Call later']);
  });

  it('gives a new result a free code when a renamed one still holds the code of its name', async () => {
    const { dispositions } = await save(me, [], [interested]);
    const saved = await save(me, ids(dispositions), [
      { key: 1, code: 'interested', label: 'Call later', nextAction: 'callback' },
      { key: 2, label: 'Interested', nextAction: 'qualified' },
      { key: 3, label: 'Interested two', nextAction: 'qualified' },
    ]);
    expect(saved.dispositions.map((d) => [d.label, d.code])).toEqual([
      ['Call later', 'interested'],
      ['Interested', 'interested_2'],
      ['Interested two', 'interested_two'],
    ]);
  });
});

describe('crm.score_rule.set', () => {
  const old = (points: number) => ({ factor: 'age_days', match: { minDays: 3600 }, points });
  const dealers = { factor: 'segment', match: { segments: ['dealer_wholesale'] }, points: 5 };
  const save = (who: Principal, opened: readonly string[], rules: unknown[]) =>
    run<ScoreRuleListDto>(who, setScoreRules, { ...SCOPE, opened, rules });
  const live = () =>
    asMigrator(
      (m) => m<{ points: number }[]>`
        select points from lead_score_rules
         where entity_id = ${E} and segment = ${SCOPE.segment} and archived_at is null
         order by position`,
    ).then((rows) => rows.map((r) => r.points));

  it('refuses rules another person changed, says who changed what, and writes nothing', async () => {
    const opened = ids((await save(me, [], [old(10)])).rules);
    await save(other, opened, [old(20), dealers]);
    expect(await refused(save(me, opened, [old(30)]))).toEqual({
      reason: 'score_rules_changed_meanwhile',
      changed: {
        by: [OTHER],
        self: false,
        things: [
          { how: 'changed', field: 'age_days' },
          { how: 'added', field: 'segment' },
        ],
      },
    });
    expect(await live()).toEqual([20, 5]);
  });

  it('two people who save at the same moment never both succeed, 25 tries of 25', async () => {
    for (let n = 1; n <= 25; n += 1) {
      const opened = await asMigrator(
        (m) => m<{ id: string }[]>`
          select id from lead_score_rules
           where entity_id = ${E} and segment = ${SCOPE.segment} and archived_at is null`,
      ).then(ids);
      const answers = await Promise.allSettled([
        save(me, opened, [old(n)]),
        save(other, opened, [old(-n)]),
      ]);
      const saved = answers.filter((a) => a.status === 'fulfilled');
      const told = answers.filter((a) => a.status === 'rejected');
      expect({ n, saved: saved.length, live: (await live()).length }).toEqual({
        n,
        saved: 1,
        live: 1,
      });
      expect(told[0]?.reason).toMatchObject({
        code: 'conflict',
        details: { reason: 'score_rules_changed_meanwhile' },
      });
    }
  }, 60_000);

  it('two at the same moment, on a scope that has no rule yet: the second waits, then is told', async () => {
    const input = { ...SCOPE, opened: [], rules: [old(10)] };
    const met = await meets(await heldCommand(other, setScoreRules, input), () =>
      save(me, [], [old(20)]),
    );
    expect(met).toMatchObject({ waited: true, refused: 'score_rules_changed_meanwhile' });
    expect(await live()).toEqual([10]);
  });
});

describe('projects.template.publish', () => {
  const segment = 'commercial_epc';
  const step = (key: string, title = `Step ${key}`) => ({ key, title, requires: [] });
  const save = (who: Principal, version: number, steps: unknown[]) =>
    run<ProjectTemplateDto>(who, publishProjectTemplate, {
      entityId: E,
      segment,
      openedVersion: version,
      steps,
    });
  const newest = () => openedVersion({ entityId: E, segment });

  it('refuses steps another person published, says who changed what, and writes nothing', async () => {
    const { version } = await save(me, await newest(), [step('survey'), step('install')]);
    await save(other, version, [step('survey', 'Site visit'), step('net_meter')]);
    expect(await refused(save(me, version, [step('install'), step('survey')]))).toEqual({
      reason: 'project_template_changed',
      changed: {
        by: [OTHER],
        self: false,
        things: [
          { how: 'changed', name: 'Step survey' },
          { how: 'removed', name: 'Step install' },
          { how: 'added', name: 'Step net_meter' },
        ],
      },
    });
    expect(await newest()).toBe(version + 1);
  });

  it('refuses the standard steps once somebody has published, and a version nobody published', async () => {
    const first = await newest();
    const { version } = await save(other, first, [step('survey')]);
    if (first === 0) {
      expect((await refused(save(me, 0, [step('install')]))).changed).toEqual({
        by: [OTHER],
        self: false,
        things: [],
      });
    }
    expect((await refused(save(me, version + 7, [step('install')]))).reason).toBe(
      'project_template_changed',
    );
    expect(await newest()).toBe(version);
  });

  it('two at the same moment: the second waits, then is told', async () => {
    const version = await newest();
    const input = { entityId: E, segment, openedVersion: version, steps: [step('survey')] };
    const met = await meets(await heldCommand(other, publishProjectTemplate, input), () =>
      refused(save(me, version, [step('install')])),
    );
    // The second is told who and what too, as if it had come a minute later.
    expect(met).toMatchObject({
      waited: true,
      other: { reason: 'project_template_changed', changed: { by: [OTHER] } },
    });
    expect(await newest()).toBe(version + 1);
  });
});

describe('projects.checklist.publish', () => {
  const of = { entityId: E, segment: 'commercial_epc', stepKey: 'opened_suite' };
  const item = (key: string, label = `Item ${key}`) => ({ key, label, kind: 'yes_no' });
  const save = (who: Principal, version: number, items: unknown[]) =>
    run<ChecklistDto>(who, publishChecklist, { ...of, openedVersion: version, items });

  it('refuses a checklist another person published, says who changed what, and writes nothing', async () => {
    const { version } = await save(me, await openedVersion(of), [item('earthing'), item('tidy')]);
    await save(other, version, [item('earthing', 'Earth wire'), item('tidy'), item('photo')]);
    expect(await refused(save(me, version, [item('tidy')]))).toEqual({
      reason: 'checklist_changed',
      changed: {
        by: [OTHER],
        self: false,
        things: [
          { how: 'changed', name: 'Item earthing' },
          { how: 'added', name: 'Item photo' },
        ],
      },
    });
    expect(await openedVersion(of)).toBe(version + 1);
  });

  it('refuses a first checklist where somebody has just made one', async () => {
    await save(other, 0, [item('earthing')]);
    expect((await refused(save(me, 0, [item('tidy')]))).changed.things).toEqual([
      { how: 'added', name: 'Item earthing' },
    ]);
  });
});

describe('documents.requirement.set', () => {
  // The step of the company's PM Surya Ghar papers this suite fills by itself.
  const step = { entityId: E, flow: 'surya_ghar' };
  const asked = { mandatory: true, active: true };
  const rule = (kind: string, over: object = {}) => ({ ...asked, acceptedKinds: [kind], ...over });
  let stepKey: string;

  type Stored = Pick<DocumentRequirementDto, 'mandatory' | 'active' | 'position'> & {
    key: string;
  };
  const stored = () =>
    asMigrator(
      (m) => m<Stored[]>`
        select requirement_key as key, mandatory, active, position from document_requirements
         where entity_id = ${E} and flow = 'surya_ghar' and step_key = ${stepKey}
         order by position, requirement_key`,
    ).then((rows) => rows.map((r) => ({ ...r })));
  const set = (who: Principal, mode: string, requirementKey: string, more: object) =>
    run<DocumentRequirementDto>(who, setDocumentRequirement, {
      ...step,
      stepKey,
      mode,
      requirementKey,
      ...more,
    });
  const order = async () => (await stored()).map((r) => r.key);

  beforeAll(async () => {
    // A step of the flow with no paper of the seed, so that nothing of it needs putting back.
    const [free] = await asMigrator(
      (m) => m<{ key: string }[]>`
        select s.key from unnest(${[...DOCUMENT_STEP_KEYS.surya_ghar]}::text[]) as s(key)
         where not exists (select 1 from document_requirements r
                            where r.entity_id = ${E} and r.flow = 'surya_ghar'
                              and r.step_key = s.key)
         limit 1`,
    );
    if (free === undefined) throw new Error('every step has papers of the seed');
    stepKey = free.key;
  });
  beforeEach(async () => {
    await set(me, 'add', 'agreement', rule('agreement'));
    await set(me, 'add', 'bank_proof', rule('bank_proof'));
    await set(me, 'add', 'property_papers', rule('property_papers'));
  });

  it('adds last, and a move writes the places alone', async () => {
    expect((await stored()).map((r) => [r.key, r.position])).toEqual([
      ['agreement', 1],
      ['bank_proof', 2],
      ['property_papers', 3],
    ]);
    const opened = await order();
    const moved = await set(me, 'move', 'property_papers', { opened, by: 'up' });
    expect(moved.position).toBe(2);
    expect((await stored()).map((r) => [r.key, r.position])).toEqual([
      ['agreement', 1],
      ['property_papers', 2],
      ['bank_proof', 3],
    ]);
    const [last] = await asMigrator(
      (m) => m<{ after: Record<string, unknown> }[]>`
        select after_json as after from audit_logs
         where aggregate_type = 'document_requirement' and aggregate_id = ${moved.id}
         order by created_at desc, id desc limit 1`,
    );
    expect(last?.after).toEqual({
      flow: 'surya_ghar',
      stepKey,
      requirementKey: 'property_papers',
      position: 2,
    });
  });

  it('a move from a page read before another person’s change leaves the new rule as it is', async () => {
    // Two pages: this one is read, then the other person makes the paper good to have.
    const opened = await order();
    await set(other, 'change', 'property_papers', {
      opened: rule('property_papers'),
      ...rule('property_papers', { mandatory: false }),
    });
    await set(other, 'change', 'bank_proof', {
      opened: rule('bank_proof'),
      ...rule('bank_proof', { active: false }),
    });
    await set(me, 'move', 'property_papers', { opened, by: 'up' });
    expect(await stored()).toEqual([
      { key: 'agreement', mandatory: true, active: true, position: 1 },
      { key: 'property_papers', mandatory: false, active: true, position: 2 },
      { key: 'bank_proof', mandatory: true, active: false, position: 3 },
    ]);
  });

  it('a rule saved from a page read before another person’s move leaves the new place', async () => {
    await set(other, 'move', 'property_papers', { opened: await order(), by: 'up' });
    await set(me, 'change', 'property_papers', {
      opened: rule('property_papers'),
      ...rule('property_papers', { mandatory: false }),
    });
    expect((await stored())[1]).toEqual({
      key: 'property_papers',
      mandatory: false,
      active: true,
      position: 2,
    });
  });

  it('refuses a rule another person changed, and names them, not who moved it since', async () => {
    const opened = rule('agreement');
    await set(other, 'change', 'agreement', { opened, ...rule('agreement', { mandatory: false }) });
    await set(third, 'move', 'agreement', { opened: await order(), by: 'down' });
    const before = await stored();
    const mine = { opened, ...rule('agreement', { acceptedKinds: ['agreement', 'bank_proof'] }) };
    expect(await refused(set(me, 'change', 'agreement', mine))).toEqual({
      reason: 'document_requirement_changed',
      changed: { by: [OTHER], self: false, things: [{ how: 'changed', field: 'mandatory' }] },
    });
    expect(await stored()).toEqual(before);
  });

  it('refuses a move in an order another person changed, and says who', async () => {
    const opened = await order();
    await set(third, 'move', 'agreement', { opened, by: 'down' });
    const before = await stored();
    expect(await refused(set(me, 'move', 'property_papers', { opened, by: 'up' }))).toEqual({
      reason: 'document_requirements_changed',
      changed: { by: [THIRD], self: false, things: [{ how: 'order' }] },
    });
    expect(await stored()).toEqual(before);
  });

  it('two at the same moment: the second waits, then is told', async () => {
    const opened = await order();
    const first = await heldCommand(other, setDocumentRequirement, {
      ...step,
      stepKey,
      mode: 'move',
      requirementKey: 'agreement',
      opened,
      by: 'down',
    });
    const met = await meets(first, () => set(me, 'move', 'agreement', { opened, by: 'down' }));
    expect(met).toMatchObject({ waited: true, refused: 'document_requirements_changed' });
    expect(await order()).toEqual(['bank_proof', 'agreement', 'property_papers']);
  });

  it('two added at the same moment each have a place of their own', async () => {
    const first = await heldCommand(other, setDocumentRequirement, {
      ...step,
      stepKey,
      mode: 'add',
      requirementKey: 'electricity_bill',
      ...rule('electricity_bill'),
    });
    const met = await meets(first, () => set(me, 'add', 'identity_proof', rule('identity_proof')));
    expect(met).toMatchObject({ waited: true, refused: undefined });
    expect((await stored()).slice(3).map((r) => [r.key, r.position])).toEqual([
      ['electricity_bill', 4],
      ['identity_proof', 5],
    ]);
  });

  it('numbers two papers with the same place afresh, in the order the page shows them', async () => {
    await asMigrator(
      (m) => m`update document_requirements set position = 1
                where entity_id = ${E} and flow = 'surya_ghar' and step_key = ${stepKey}`,
    );
    const opened = ['agreement', 'bank_proof', 'property_papers'];
    await set(me, 'move', 'property_papers', { opened, by: 'up' });
    expect((await stored()).map((r) => [r.key, r.position])).toEqual([
      ['agreement', 1],
      ['property_papers', 2],
      ['bank_proof', 3],
    ]);
  });
});

describe('crm.referral_partner.set', () => {
  const code = () => `Z${testTag(7)}`.toUpperCase();
  let accountId: string;
  const save = (who: Principal, opened: object | null, now: object) =>
    run<{ code: string; isActive: boolean }>(who, setReferralPartner, {
      accountId,
      opened,
      ...now,
    });
  const stored = () =>
    asMigrator(
      (m) => m<{ code: string; active: boolean }[]>`
        select code, is_active as active from referral_partners where account_id = ${accountId}`,
    ).then((rows) => rows.map((r) => ({ ...r })));

  beforeEach(async () => {
    accountId = newId();
    await asMigrator(async (m) => {
      await m`insert into accounts (id, type, name, created_by)
        values (${accountId}, 'referral_partner', 'Opened suite partner', ${me.id})`;
      await m`insert into account_entities (id, account_id, entity_id, owner_id, created_by)
        values (${newId()}, ${accountId}, ${E}, ${me.id}, ${me.id})`;
    });
  });
  afterEach(async () => {
    await asMigrator(async (m) => {
      await m`delete from referral_partners where account_id = ${accountId}`;
      await m`update accounts set archived_at = now() where id = ${accountId}`;
    });
  });

  it('never puts back a code another person stopped, and says who and what', async () => {
    const first = code();
    const opened = { code: first, isActive: true };
    await save(me, null, opened);
    await save(other, opened, { code: first, isActive: false });
    expect(await refused(save(me, opened, { code: code(), isActive: true }))).toEqual({
      reason: 'referral_partner_changed',
      changed: { by: [OTHER], self: false, things: [{ how: 'changed', field: 'codeActive' }] },
    });
    expect(await stored()).toEqual([{ code: first, active: false }]);
  });

  it('two who give a first code at the same moment: the second waits, then is told', async () => {
    const first = code();
    const input = { accountId, opened: null, code: first, isActive: true };
    const met = await meets(await heldCommand(other, setReferralPartner, input), () =>
      refused(save(me, null, { code: code(), isActive: true })),
    );
    expect(met).toMatchObject({
      waited: true,
      other: {
        reason: 'referral_partner_changed',
        changed: { by: [OTHER], things: [{ how: 'added', field: 'code' }] },
      },
    });
    expect(await stored()).toEqual([{ code: first, active: true }]);
  });
});

describe('crm.source.set', () => {
  const lines = async () =>
    asMigrator(
      (m) => m<{ id: string }[]>`
        select id from pipelines where entity_id is null and is_active order by key`,
    ).then(ids);
  const openedOf = ({ name, pipelineId, fieldMap, consent, pageTokenSet }: IngestSourceDto) => ({
    name,
    pipelineId,
    fieldMap,
    consent,
    pageTokenSet,
  });
  const made: string[] = [];
  const connect = async (pipelineId: string) => {
    const site = await run<IngestSourceDto>(me, setIngestSource, {
      entityId: E,
      provider: 'website',
      externalId: `opened-${testTag(8)}.example`,
      name: 'Opened suite site',
      pipelineId,
      fieldMap: {},
      consent: null,
    });
    made.push(site.id);
    return site;
  };
  const save = (who: Principal, site: IngestSourceDto, change: object) =>
    run<IngestSourceDto>(who, setIngestSource, {
      entityId: E,
      sourceId: site.id,
      opened: openedOf(site),
      provider: site.provider,
      externalId: site.externalId,
      name: site.name,
      pipelineId: site.pipelineId,
      fieldMap: site.fieldMap,
      consent: site.consent,
      ...change,
    });
  afterAll(async () => {
    await asMigrator((m) => m`delete from ingest_sources where id = any(${made}::uuid[])`);
  });

  it('never puts back the business line another person chose, and says who and what', async () => {
    const [first = '', second = ''] = await lines();
    const site = await connect(first);
    await save(other, site, { pipelineId: second });
    expect(await refused(save(me, site, { name: 'A better name' }))).toEqual({
      reason: 'lead_source_changed',
      changed: { by: [OTHER], self: false, things: [{ how: 'changed', field: 'pipelineId' }] },
    });
    const consent = {
      questionKey: 'agree',
      textVersion: 'v1',
      channels: ['call'],
      purpose: 'service',
    };
    const again = await save(
      me,
      { ...site, pipelineId: second },
      { fieldMap: { a: 'phone' }, consent },
    );
    expect(again).toMatchObject({ name: 'Opened suite site', pipelineId: second });
    expect((await refused(save(third, { ...site, pipelineId: second }, {}))).changed).toEqual({
      by: [ME],
      self: false,
      things: [
        { how: 'changed', field: 'fieldMap' },
        { how: 'changed', field: 'consent' },
      ],
    });
  });

  it('takes a change only with what it was opened on', async () => {
    const [first = ''] = await lines();
    const site = await connect(first);
    const without = run(me, setIngestSource, {
      entityId: E,
      sourceId: site.id,
      provider: site.provider,
      externalId: site.externalId,
      name: 'Without a word',
      pipelineId: first,
      fieldMap: {},
      consent: null,
    });
    await expect(without).rejects.toMatchObject({ code: 'validation_failed' });
  });

  it('two at the same moment: the second waits, then is told', async () => {
    const [first = '', second = ''] = await lines();
    const site = await connect(first);
    const input = {
      entityId: E,
      sourceId: site.id,
      opened: openedOf(site),
      provider: site.provider,
      externalId: site.externalId,
      name: site.name,
      pipelineId: second,
      fieldMap: {},
      consent: null,
    };
    const met = await meets(await heldCommand(other, setIngestSource, input), () =>
      save(me, site, { name: 'A better name' }),
    );
    expect(met).toMatchObject({ waited: true, refused: 'lead_source_changed' });
  });
});

describe('the name of who changed it', () => {
  const step = { key: 1, label: 'Interested', nextAction: 'callback' };
  /** What `viewer` is told once `changer` has changed the list they had open. */
  async function toldTo(viewer: Principal, changer: string | null): Promise<ChangedMeanwhile> {
    const save = (who: Principal, opened: readonly string[], label: string) =>
      run<DispositionListDto>(who, setDispositions, {
        ...SCOPE,
        opened,
        dispositions: [{ ...step, code: 'interested', label }],
      });
    await clean();
    const opened = ids((await save(me, [], 'Interested')).dispositions);
    const { dispositions } = await save(other, opened, 'Keen');
    // Written by whoever is asked about: a worker or the seed cannot run the command themselves.
    await asMigrator(async (m) => {
      await m`update call_dispositions set created_by = ${changer} where id = ${dispositions[0]?.id ?? ''}`;
      await m`update call_dispositions set updated_by = ${changer} where id = ${opened[0] ?? ''}`;
    });
    try {
      return (await refused(save(viewer, opened, 'Later'))).changed;
    } finally {
      await asMigrator(
        (m) =>
          m`update call_dispositions set created_by = ${me.id} where id = any(${[...opened, ...ids(dispositions)]}::uuid[])`,
      );
    }
  }
  const things = [{ how: 'changed', name: 'Interested' }];
  const nobody = { by: [], self: false, things };

  it('is told of a person of the company, and not of one who has a role in another alone', async () => {
    const one = await personIn([E], 'Of one company');
    const here = await personIn([E], 'A colleague here');
    const both = await personIn([1, E], 'In two companies');
    const elsewhere = await personIn([1], 'Of another company');
    expect(await toldTo(one, here.id)).toMatchObject({ by: ['A colleague here'] });
    expect(await toldTo(one, both.id)).toMatchObject({ by: ['In two companies'] });
    expect(await toldTo(one, elsewhere.id)).toEqual(nobody);
    // Who works in both sees both, but only as far as the companies of the request go.
    expect(await toldTo(both, elsewhere.id)).toMatchObject({ by: ['Of another company'] });
    const narrowed = principalFor('executive', [E], { id: both.id });
    expect(await toldTo(narrowed, elsewhere.id)).toEqual(nobody);
  });

  it('is told of a person turned off since, and not of one whose roles were taken away', async () => {
    const one = await personIn([E], 'Of one company');
    const left = await personIn([E], 'Left last week');
    await asMigrator((m) => m`update users set status = 'offboarded' where id = ${left.id}`);
    expect(await toldTo(one, left.id)).toMatchObject({ by: ['Left last week'] });
    await asMigrator((m) => m`delete from user_entity_roles where user_id = ${left.id}`);
    expect(await toldTo(one, left.id)).toEqual(nobody);
  });

  it('is no name for the platform, an agent or a row nobody is recorded for', async () => {
    const [agent] = await asMigrator(
      (m) => m<{ id: string }[]>`select id from principals where kind = 'agent' limit 1`,
    );
    expect(await toldTo(me, SYSTEM_WORKERS_PRINCIPAL_ID)).toEqual(nobody);
    expect(await toldTo(me, agent?.id ?? null)).toEqual(nobody);
  });

  it('opens the audit trail to nobody: without the right to read it, or its company, no name', async () => {
    const [free] = DOCUMENT_STEP_KEYS.surya_ghar.slice(-1);
    const place = { entityId: E, flow: 'surya_ghar', stepKey: free, requirementKey: 'agreement' };
    const rule = { mandatory: true, acceptedKinds: ['agreement'], active: true };
    const set = (who: Principal, input: object) =>
      run<DocumentRequirementDto>(who, setDocumentRequirement, { ...place, ...input });
    const { id } = await set(me, { mode: 'add', ...rule });
    await set(other, { mode: 'change', opened: rule, ...rule, mandatory: false });
    const stale = { mode: 'change', opened: rule, ...rule, active: false };
    expect((await refused(set(me, stale))).changed.by).toEqual([OTHER]);

    const noAudit: Principal = {
      ...me,
      permissions: me.permissions.filter((p) => p.key !== 'audit.read'),
    };
    expect((await refused(set(noAudit, stale))).changed).toEqual({
      by: [],
      self: false,
      things: [{ how: 'changed', field: 'mandatory' }],
    });
    // The helper reads as its caller: from another company the same record has no trail.
    const asked = (who: Principal) =>
      asPrincipal(who, (context) =>
        lastChangers({ ...context, now: new Date() } as CommandContext, 'document_requirement', [
          { ids: [id], fields: ['mandatory'] },
        ]),
      );
    expect(await asked(me)).toEqual([other.id]);
    expect(await asked(noAudit)).toEqual([]);
    expect(await asked(principalFor('executive', [1], { id: me.id }))).toEqual([]);
  });
});
