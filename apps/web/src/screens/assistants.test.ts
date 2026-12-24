import type { AgentSettingDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { AGENT_ROLES } from './contract-values';
import {
  ASSISTANT_SLUGS,
  assistantHref,
  assistantOf,
  assistantView,
  decisionsOf,
  recordPeriod,
  recordVerdict,
  standingOf,
} from './assistants';

type Kind = AgentSettingDto['actionTypes'][number];

const kind = (given: Partial<Kind> = {}): Kind => ({
  actionType: 'crm.lead.qualify',
  autonomy: null,
  effective: { autonomy: 'suggest', source: 'default', automaticHeld: false },
  inherited: { autonomy: 'suggest', source: 'default', automaticHeld: false },
  shadowOnly: false,
  automaticAvailable: true,
  decided: 0,
  unedited: 0,
  edited: 0,
  rejected: 0,
  uneditedShare: null,
  meetsRule: false,
  lastDemotion: null,
  ...given,
});

const setting = (given: Partial<AgentSettingDto> = {}): AgentSettingDto =>
  ({
    agent: 'agent:triage',
    autonomy: null,
    effective: { autonomy: 'suggest', source: 'default', automaticHeld: false },
    inherited: { autonomy: 'suggest', source: 'default', automaticHeld: false },
    dailySpendCapPaise: 100_00,
    groupCapPaise: null,
    companiesWithCap: 0,
    stopped: false,
    actionTypes: [kind()],
    ...given,
  }) as AgentSettingDto;

describe('the address of an assistant', () => {
  it('names each assistant once, and names none it does not have', () => {
    for (const agent of AGENT_ROLES) expect(assistantOf(ASSISTANT_SLUGS[agent])).toBe(agent);
    expect(new Set(Object.values(ASSISTANT_SLUGS)).size).toBe(AGENT_ROLES.length);
    expect(assistantOf('runs')).toBeUndefined();
    expect(assistantOf('toString')).toBeUndefined();
  });

  it('keeps the tab and the company, and leaves the first tab out', () => {
    expect(assistantHref('agent:triage')).toBe('/admin/agents/lead-sorting');
    expect(assistantHref('agent:copilot', { company: 2 })).toBe(
      '/admin/agents/call-notes?company=2',
    );
    expect(assistantHref('agent:sizing', { view: 'record', company: 1, from: '2026-10-01' })).toBe(
      '/admin/agents/draft-quotes?company=1&view=record&from=2026-10-01',
    );
    expect(assistantView('record')).toBe('record');
    expect(assistantView(['runs', 'record'])).toBe('settings');
    expect(assistantView('nothing')).toBe('settings');
  });

  it('opens the record of the same assistant from the address of each old report', async () => {
    const redirects = (await nextConfig.redirects?.()) ?? [];
    const old = ['shadow', 'concierge', 'copilot', 'sizing', 'orchestrator'];
    expect(redirects.map((r) => r.source)).toEqual(old.map((r) => `/admin/agents/${r}`));
    for (const { source, destination } of redirects) {
      const slug = destination.replace('/admin/agents/', '').replace('?view=record', '');
      const report = source.replace('/admin/agents/', '');
      expect(assistantOf(slug)).toBe(`agent:${report === 'shadow' ? 'triage' : report}`);
      expect(destination).toMatch(/\?view=record$/);
    }
    // No old address is the name of an assistant now, which the redirect would then hide.
    for (const report of old) expect(assistantOf(report)).toBeUndefined();
  });
});

describe('what a row says an assistant may do', () => {
  it('says first that it is stopped, then that without a limit it makes no call', () => {
    expect(standingOf(setting({ stopped: true, dailySpendCapPaise: null }))).toEqual({
      state: 'stopped',
    });
    expect(standingOf(setting({ dailySpendCapPaise: null }))).toEqual({ state: 'no_limit' });
    expect(standingOf(setting({ dailySpendCapPaise: null, groupCapPaise: 50_00 })).state).toBe(
      'works',
    );
  });

  it('says it works in the companies with a limit of their own when they share none', () => {
    expect(standingOf(setting({ dailySpendCapPaise: null, companiesWithCap: 3 }))).toEqual({
      state: 'some_companies',
      companies: 3,
    });
    // A limit for all of them together is the one that counts.
    expect(standingOf(setting({ dailySpendCapPaise: 50_00, companiesWithCap: 3 })).state).toBe(
      'works',
    );
  });

  it('takes the furthest any kind may go, and counts those that stay below it', () => {
    const levels = (['shadow', 'needs_approval', 'suggest'] as const).map((autonomy) =>
      kind({ effective: { autonomy, source: 'agent_company', automaticHeld: false } }),
    );
    expect(standingOf(setting({ actionTypes: levels }))).toEqual({
      state: 'works',
      level: 'needs_approval',
      below: 2,
    });
    // One that runs nothing only practises, whatever is set for it.
    expect(
      standingOf(
        setting({
          actionTypes: [
            kind({
              shadowOnly: true,
              effective: {
                autonomy: 'needs_approval',
                source: 'agent_company',
                automaticHeld: false,
              },
            }),
          ],
        }),
      ),
    ).toEqual({ state: 'works', level: 'shadow', below: 0 });
  });
});

describe('what the record says', () => {
  it('adds up the decisions of every kind', () => {
    const kinds = [kind({ decided: 10, unedited: 9 }), kind({ decided: 4, unedited: 1 })];
    expect(decisionsOf(setting({ actionTypes: kinds }))).toEqual({ decided: 14, unedited: 10 });
  });

  it('says the rule never applies where every kind waits for a person', () => {
    const always = kind({ automaticAvailable: false, decided: 500, uneditedShare: 1 });
    expect(recordVerdict(setting({ actionTypes: [always] }))).toEqual({ verdict: 'never' });
  });

  it('names the kinds that meet the rule, else the one nearest to it', () => {
    const near = kind({ actionType: 'near', decided: 40, uneditedShare: 0.8 });
    const met = kind({ actionType: 'met', decided: 120, uneditedShare: 0.99, meetsRule: true });
    expect(recordVerdict(setting({ actionTypes: [near, met] }))).toEqual({
      verdict: 'enough',
      kinds: ['met'],
    });
    expect(recordVerdict(setting({ actionTypes: [kind({ actionType: 'far' }), near] }))).toEqual({
      verdict: 'short',
      kind: 'near',
      decided: 40,
      share: 0.8,
    });
  });

  it('opens on as many days as the rule looks back, today included', () => {
    expect(recordPeriod('2026-12-24', 90)).toEqual({ from: '2026-09-26', to: '2026-12-24' });
    expect(recordPeriod('2026-12-24', 1)).toEqual({ from: '2026-12-24', to: '2026-12-24' });
  });
});
