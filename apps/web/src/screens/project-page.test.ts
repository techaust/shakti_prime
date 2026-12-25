import { hasGrant, type PermissionKey, type Scope } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { projectMove, projectRights, stageDay, stageState, tabWaits } from './project-page';

const ME = '01990000-0000-7000-8000-000000000001';
const OTHER = '01990000-0000-7000-8000-000000000002';
const nobody = { ownerId: OTHER, assigneeIds: [] };

function rights(
  grants: Partial<Record<PermissionKey, Scope>>,
  project: Parameters<typeof projectRights>[2] = nobody,
) {
  const permissions = Object.entries(grants).map(([key, scope]) => ({
    key: key as PermissionKey,
    scope,
  }));
  return projectRights(ME, (key, scope) => hasGrant(permissions, key, scope), project);
}

describe('what a person may do on a project', () => {
  it('lets somebody on the project write it, and nobody else of their role', () => {
    const own = { 'projects.write': 'own' } as const;
    expect(rights(own).writes).toBe(false);
    expect(rights(own, { ownerId: ME, assigneeIds: [] }).writes).toBe(true);
    const assigned = rights(own, { ownerId: OTHER, assigneeIds: [ME] });
    expect(assigned.writes).toBe(true);
    expect(assigned.manages).toBe(false);
  });

  it('lets a manager of the company write every project', () => {
    const manager = rights({ 'projects.write': 'entity' });
    expect(manager.manages && manager.writes).toBe(true);
  });

  it('keeps costs, money and charges apart', () => {
    const costs = rights({ 'finance.cost.read': 'entity' });
    expect(costs.readsCosts).toBe(true);
    expect(costs.writesCosts || costs.readsMoney).toBe(false);
  });

  it('offers the customer’s messages to a seller, not to an engineer', () => {
    expect(rights({ 'crm.account.read': 'own' }).writesToCustomer).toBe(true);
    expect(rights({ 'crm.account.read': 'own', 'projects.write': 'own' }).writesToCustomer).toBe(
      false,
    );
  });
});

describe('the one move of a project', () => {
  const manager = rights({ 'projects.write': 'entity' });
  const reader = rights({ 'projects.read': 'entity' });
  const step = (key: string, state: 'done' | 'open') =>
    ({ key, title: null, state }) as Parameters<typeof projectMove>[0]['milestones'][number];
  const standard = (...milestones: ReturnType<typeof step>[]) =>
    ({ state: 'active', flow: 'standard', milestones }) as const;
  const rooftop: Parameters<typeof projectMove>[0] = {
    state: 'active',
    flow: 'surya_ghar',
    milestones: [],
  };

  it('marks the first open step done, then finishes the project', () => {
    expect(
      projectMove(standard(step('survey', 'done'), step('dispatch', 'open')), null, manager),
    ).toEqual({ kind: 'step', step: { key: 'dispatch', title: null } });
    expect(projectMove(standard(step('survey', 'done')), null, manager)).toEqual({
      kind: 'finish',
    });
  });

  it('is none for a reader, on hold, or while the subsidy steps could not be read', () => {
    expect(projectMove(standard(step('survey', 'open')), null, reader)).toBeUndefined();
    expect(
      projectMove({ ...standard(step('survey', 'open')), state: 'on_hold' }, null, manager),
    ).toBeUndefined();
    expect(projectMove(rooftop, undefined, manager)).toBeUndefined();
  });

  it('starts a rooftop’s subsidy steps, and leaves an approval to its answer', () => {
    expect(projectMove(rooftop, null, manager)).toEqual({ kind: 'start' });
    expect(
      projectMove(rooftop, { stage: 'feasibility', loadEnhancementRequired: false }, manager),
    ).toBeUndefined();
    expect(
      projectMove(rooftop, { stage: 'survey', loadEnhancementRequired: false }, manager)?.kind,
    ).toBe('stage');
  });
});

describe('a rooftop’s line of stages', () => {
  it('stands past, here or to come', () => {
    const at = { stage: 'feasibility' } as const;
    expect(stageState('survey', at)).toBe('done');
    expect(stageState('feasibility', at)).toBe('now');
    expect(stageState('dbt_tracking', at)).toBe('next');
    expect(stageState('dbt_tracking', { stage: 'completed' })).toBe('done');
    expect(stageState('survey', null)).toBe('next');
  });

  it('shows a day only where one is held', () => {
    const flow = {
      registeredOn: '2026-12-01',
      feasibilityApprovedOn: null,
      netMeterInstalledOn: null,
      subsidyCreditedOn: null,
      gates: [{ gate: 'feasibility', decidedAt: '2026-12-09T06:00:00.000Z' }],
    } as unknown as Parameters<typeof stageDay>[1];
    expect(stageDay('survey', flow, '2026-11-28T06:00:00.000Z')).toBe('2026-11-28T06:00:00.000Z');
    expect(stageDay('portal_registration', flow, null)).toBe('2026-12-01');
    expect(stageDay('feasibility', flow, null)).toBe('2026-12-09T06:00:00.000Z');
    expect(stageDay('installation', flow, null)).toBeNull();
    expect(stageDay('dbt_tracking', flow, null)).toBeNull();
  });
});

describe('what waits behind a tab', () => {
  const need = (requirementKey: 'electricity_bill' | 'site_photos') => ({
    requirementKey,
    stepKey: 'survey',
  });
  const papers = (over: Partial<Parameters<typeof tabWaits>[0]> = {}) => ({
    neededNow: [need('electricity_bill'), need('site_photos')],
    toFile: 1,
    mayFile: false,
    fileElsewhere: [],
    ...over,
  });

  it('counts the papers for everybody, and calls whoever files them or may ask for them', () => {
    expect(tabWaits(papers({ mayFile: true }), undefined, { writes: false }).papers).toEqual({
      count: 3,
      mine: true,
    });
    expect(tabWaits(papers(), undefined, { writes: true }).papers.mine).toBe(true);
    // Nothing to ask the customer for, and not theirs to file.
    const photos = papers({ neededNow: [need('site_photos')] });
    expect(tabWaits(photos, undefined, { writes: true }).papers).toEqual({ count: 2, mine: false });
    expect(tabWaits(papers(), undefined, { writes: false }).papers).toEqual({
      count: 3,
      mine: false,
    });
    expect(tabWaits(undefined, undefined, { writes: true }).papers.count).toBe(0);
  });

  it('calls nobody to file an identity paper they may not file', () => {
    const only = { neededNow: [need('site_photos')], toFile: 0, mayFile: true };
    const count = (fileElsewhere: ('site_photos' | 'identity_proof')[]) =>
      tabWaits({ ...only, fileElsewhere }, undefined, { writes: false }).papers;
    expect(count([])).toEqual({ count: 1, mine: true });
    expect(count(['site_photos'])).toEqual({ count: 1, mine: false });
  });

  it('counts a check for everybody, and calls only whoever acts on it', () => {
    const row = (action: 'sign_off' | null) => ({
      waiting: { kind: 'check_to_sign' as const, action },
    });
    expect(tabWaits(undefined, row('sign_off'), { writes: false }).checks).toEqual({
      count: 1,
      mine: true,
    });
    expect(tabWaits(undefined, row(null), { writes: true }).checks).toEqual({
      count: 1,
      mine: false,
    });
    expect(tabWaits(undefined, null, { writes: true }).checks).toEqual({ count: 0, mine: false });
  });
});
