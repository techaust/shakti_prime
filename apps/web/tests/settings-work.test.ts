import type { Principal } from '@shakti/contracts';
import { closeDb, createTestUser, principalFor } from '@shakti/db/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// What the settings of the sales work read for their pages (docs/runs/phase7/vs-settings-work.md):
// whether what every company shares can be changed from here, the leads a stage holds, and the call
// results that apply. The caller's session is the stand-in.

const request: { principal: Principal | undefined } = { principal: undefined };
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('../src/auth/current-principal', () => ({
  currentPrincipal: () => Promise.resolve(request.principal),
}));
const {
  callResults,
  listCommissionRules,
  listDispositions,
  pipelineSettings,
  pipelinesToChange,
  savePipeline,
  scoreRules,
  setDispositions,
} = await import('../src/actions/crm-settings');

let executive: Principal;

beforeAll(async () => {
  const roles = [1, 2, 3, 4].map((entityId) => ({ entityId, roleKey: 'executive' as const }));
  executive = principalFor('executive', [1, 2, 3, 4], { id: (await createTestUser(roles)).id });
});
afterAll(closeDb);
beforeEach(() => {
  request.principal = executive;
});

const from = (entityIds: number[]): Principal => ({ ...executive, entityIds });
async function data<T>(answer: Promise<{ ok: true; data: T } | { ok: false }>): Promise<T> {
  const result = await answer;
  if (!result.ok) throw new Error('the read was refused');
  return result.data;
}

describe('what every company shares', () => {
  const shared = { entityId: null, segment: null };
  const reads = {
    pipelineSettings: () => pipelineSettings(),
    pipelinesToChange: () => pipelinesToChange(),
    callResults: () => callResults(shared),
    scoreRules: () => scoreRules(shared),
    listDispositions: () => listDispositions(shared),
    listCommissionRules: () => listCommissionRules(),
  };

  it.each(Object.entries(reads))(
    '%s says it can be changed from every company together, never from some',
    async (_, read) => {
      expect(await data<{ coversAll: boolean }>(read())).toMatchObject({ coversAll: true });
      request.principal = from([1, 2, 3]);
      expect(await data<{ coversAll: boolean }>(read())).toMatchObject({ coversAll: false });
      request.principal = undefined;
      expect(await read()).toMatchObject({ ok: false });
    },
  );

  it('is refused by the save as the page says, and the page of one company is not', async () => {
    request.principal = from([4]);
    const { pipelines } = await data(pipelinesToChange());
    const view = pipelines.find((p) => p.pipeline.key === 'farmer_pumps');
    if (view === undefined) throw new Error('no pipeline');
    const { name, lockHours, firstContactSlaMinutes } = view.pipeline;
    const answer = await savePipeline({
      pipelineId: view.pipeline.id,
      opened: {
        name,
        lockHours,
        firstContactSlaMinutes,
        stages: view.stages.map((s) => ({
          id: s.id,
          name: s.name,
          requiredFields: s.requiredFields,
        })),
      },
      name: `${name} changed`,
      lockHours,
      firstContactSlaMinutes,
      stages: view.stages.map((s) => ({
        removed: false,
        id: s.id,
        name: s.name,
        requiredFields: s.requiredFields,
      })),
    });
    expect(answer).toEqual({ ok: false, error: 'config_group_scope' });
  });
});

describe('the leads of a stage', () => {
  it('are those of the companies in view, and none at all without the right to read leads', async () => {
    const all = await data(pipelineSettings());
    const some = async (entityIds: number[]) => {
      request.principal = from(entityIds);
      return (await data(pipelineSettings())).leads ?? {};
    };
    const parts = [await some([1]), await some([2]), await some([3]), await some([4])];
    for (const [stage, count] of Object.entries(all.leads ?? {})) {
      expect(parts.reduce((sum, part) => sum + (part[stage] ?? 0), 0)).toBe(count);
    }
    request.principal = {
      ...executive,
      permissions: executive.permissions.filter((p) => p.key !== 'crm.lead.read'),
    };
    expect((await data(pipelineSettings())).leads).toBeNull();
  });
});

describe('call results', () => {
  it('are the company’s own once it has a list, the shared ones before, and never another’s', async () => {
    const scope = { entityId: 2, segment: 'dealer_wholesale' as const };
    expect((await data(callResults(scope))).applied).toMatchObject({ entityId: null });
    const own = { key: 1, label: 'Dealer calls back', nextAction: 'callback' };
    expect(await setDispositions({ ...scope, opened: [], dispositions: [own] })).toMatchObject({
      ok: true,
    });
    try {
      const { applied } = await data(callResults(scope));
      expect(applied).toMatchObject(scope);
      expect(applied.dispositions.map((d) => d.label)).toEqual(['Dealer calls back']);
      // From a view without company 2 its list is not there: the shared one is answered.
      request.principal = from([1]);
      expect((await data(callResults(scope))).applied).toMatchObject({ entityId: null });
    } finally {
      request.principal = executive;
      const { dispositions } = await data(listDispositions(scope));
      const opened = dispositions.map((d) => d.id);
      await setDispositions({ ...scope, opened, dispositions: [] });
    }
  });
});
