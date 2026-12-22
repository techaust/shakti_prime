import { describe, expect, it } from 'vitest';
import { agentNameKey, runsHref, runsQuery, traceHref } from './agent-runs';

// G6 Admin › Agents › Runs (docs/runs/phase6/g6-phase6-exit.md point 10): the list's address.

const options = {
  entityIds: [1, 2],
  fallbackEntityId: 1,
  agents: ['agent:sizing', 'agent:orchestrator'],
  outcomes: ['acted', 'filtered'],
};

describe('runsQuery', () => {
  it('reads the company, agent, outcome and cursor the address names', () => {
    expect(
      runsQuery(
        { company: '2', agent: 'agent:sizing', outcome: 'filtered', cursor: 'eyJ0Ijoi' },
        options,
      ),
    ).toEqual({ entityId: 2, agent: 'agent:sizing', outcome: 'filtered', cursor: 'eyJ0Ijoi' });
  });

  it('falls back for a company the viewer does not work for, and reads anything else as every one', () => {
    expect(
      runsQuery({ company: '9', agent: 'agent:nobody', outcome: 'won', cursor: '<b>' }, options),
    ).toEqual({ entityId: 1, agent: undefined, outcome: undefined, cursor: undefined });
    expect(runsQuery({ agent: ['agent:sizing', 'agent:orchestrator'] }, options).agent).toBe(
      undefined,
    );
  });
});

describe('the addresses', () => {
  it('names the company and only the filters given', () => {
    expect(runsHref(3)).toBe('/admin/agents/runs?company=3');
    expect(runsHref(3, { agent: 'agent:sizing', outcome: undefined, cursor: 'abc' })).toBe(
      '/admin/agents/runs?company=3&agent=agent%3Asizing&cursor=abc',
    );
    expect(traceHref(3, '01990000-0000-7000-8000-000000000001')).toBe(
      '/admin/agents/runs/01990000-0000-7000-8000-000000000001?company=3',
    );
  });

  it('names an agent by its key without the prefix', () => {
    expect(agentNameKey('agent:orchestrator')).toBe('orchestrator');
  });
});
