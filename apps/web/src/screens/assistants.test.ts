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
  notWorkingIn,
  recordPeriod,
  recordVerdict,
  standingOf,
  unansweredIn,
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

type Company = AgentSettingDto['companies'][number];
const inCompany = (
  entityId: number,
  standing: Company['standing'] = 'works',
  stop: Company['stop'] = null,
  unanswered: Company['unanswered'] = null,
): Company => ({ entityId, standing, stop, unanswered });

const setting = (given: Partial<AgentSettingDto> = {}): AgentSettingDto =>
  ({
    agent: 'agent:triage',
    autonomy: null,
    effective: { autonomy: 'suggest', source: 'default', automaticHeld: false },
    inherited: { autonomy: 'suggest', source: 'default', automaticHeld: false },
    dailySpendCapPaise: 100_00,
    groupCapPaise: null,
    companies: [inCompany(1)],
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
  const stop = {
    everyAgent: true,
    everyCompany: false,
    by: 'Asha',
    at: '2026-12-24T04:00:00.000Z',
  };
  /** One line for every way a company can stand, the way the badge says it when it is the only one. */
  const ALONE: Record<Company['standing'], ReturnType<typeof standingOf>> = {
    works: { state: 'works', level: 'suggest', below: 0 },
    stopped: { state: 'off', why: 'stopped' },
    limit_spent: { state: 'off', why: 'limit_spent' },
    group_limit_spent: { state: 'off', why: 'group_limit_spent' },
    service_down: { state: 'off', why: 'service_down' },
    no_limit: { state: 'off', why: 'no_limit' },
  };
  it.each(Object.entries(ALONE))(
    'says of one company where it is %s that and no more',
    (key, said) => {
      const standing = key as Company['standing'];
      const one = setting({
        companies: [inCompany(1, standing, standing === 'stopped' ? stop : null)],
      });
      expect(standingOf(one, true)).toEqual(said);
      // With no AI service nothing works, and a person's stop is still said.
      expect(standingOf(one, false)).toEqual(
        standing === 'stopped' ? said : { state: 'not_connected' },
      );
    },
  );

  it('says how often the service did not answer where it still works, and nowhere else', () => {
    const steady = setting({ companies: [inCompany(1), inCompany(2)] });
    expect(unansweredIn(steady)).toBeNull();
    const shaky = setting({
      companies: [
        inCompany(1, 'works', null, { runs: 4, of: 5 }),
        inCompany(2),
        inCompany(3, 'service_down', null, { runs: 5, of: 5 }),
      ],
    });
    expect(unansweredIn(shaky)).toEqual({ entityIds: [1], runs: 4, of: 5 });
    // It works in two of three, and not as it should: never the green of one that does.
    const two = setting({
      companies: [inCompany(1, 'works', null, { runs: 1, of: 5 }), inCompany(2, 'no_limit')],
    });
    expect(standingOf(two, true)).toEqual({ state: 'some_companies', companies: 1, lost: true });
  });

  it('never counts a company where it does no work, and names it with why', () => {
    // The only company with a limit is stopped: it works in none, not in one.
    const none = setting({
      dailySpendCapPaise: null,
      companies: [
        inCompany(1, 'stopped', stop),
        inCompany(2, 'no_limit'),
        inCompany(3, 'no_limit'),
      ],
    });
    expect(standingOf(none, true)).toEqual({ state: 'off', why: 'stopped' });
    expect(notWorkingIn(none)).toEqual([
      { why: 'stopped', stop, entityIds: [1] },
      { why: 'no_limit', stop: null, entityIds: [2, 3] },
    ]);
    const some = setting({
      dailySpendCapPaise: 50_00,
      companies: [
        inCompany(1),
        inCompany(2, 'limit_spent'),
        inCompany(3),
        inCompany(4, 'service_down'),
      ],
    });
    expect(standingOf(some, true)).toEqual({ state: 'some_companies', companies: 2, lost: true });
    expect(notWorkingIn(some).map((g) => g.why)).toEqual(['service_down', 'limit_spent']);
  });

  it('stays green where the others were never given a limit', () => {
    const one = setting({
      dailySpendCapPaise: null,
      companies: [inCompany(1), inCompany(2, 'no_limit')],
    });
    expect(standingOf(one, true)).toEqual({ state: 'some_companies', companies: 1, lost: false });
  });

  it('says a stop of every company once, and one reason everywhere by the badge alone', () => {
    const all = { ...stop, everyCompany: true };
    const stopped = setting({ companies: [1, 2, 3].map((id) => inCompany(id, 'stopped', all)) });
    expect(notWorkingIn(stopped)).toEqual([{ why: 'stopped', stop: all, entityIds: [1, 2, 3] }]);
    const without = setting({ companies: [1, 2, 3].map((id) => inCompany(id, 'no_limit')) });
    expect(notWorkingIn(without)).toEqual([]);
  });

  it('takes the furthest any kind may go, and counts those that stay below it', () => {
    const levels = (['shadow', 'needs_approval', 'suggest'] as const).map((autonomy) =>
      kind({ effective: { autonomy, source: 'agent_company', automaticHeld: false } }),
    );
    expect(standingOf(setting({ actionTypes: levels }), true)).toEqual({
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
        true,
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
