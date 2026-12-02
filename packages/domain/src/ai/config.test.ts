import { describe, expect, it } from 'vitest';
import { appliedAutonomy, resolveAgentConfig, type AgentConfigRow } from './config';

// How agent settings apply (docs/03-roadmap-appendix/phase1.md §7.1): a switch off at any level stops the agent;
// autonomy comes from the most specific row that sets it; the company's and the group's caps both
// apply; with none, Suggest and no cap.

const row = (over: Partial<AgentConfigRow>): AgentConfigRow => ({
  agent: 'agent:copilot',
  actionType: null,
  entityId: null,
  autonomy: null,
  dailySpendCapPaise: null,
  enabled: true,
  ...over,
});

const TASK = 'crm.task.create';

describe('resolveAgentConfig', () => {
  it('suggests, with no cap, when nothing is set', () => {
    expect(resolveAgentConfig([], 'agent:sizing', TASK, 1)).toEqual({
      enabled: true,
      autonomy: 'suggest',
      autonomySource: 'default',
      caps: [],
    });
  });

  it('keeps the Caller Co-pilot and the Concierge in Shadow, with no cap, when nothing is set', () => {
    for (const agent of ['agent:copilot', 'agent:concierge'] as const) {
      expect(resolveAgentConfig([], agent, TASK, 1)).toEqual({
        enabled: true,
        autonomy: 'shadow',
        autonomySource: 'default',
        caps: [],
      });
    }
  });

  it('is stopped by a switch off for every agent, the agent, or the company', () => {
    const every = row({ agent: null, enabled: false });
    const agent = row({ enabled: false });
    const company = row({ entityId: 1, enabled: false });
    for (const off of [every, agent, company]) {
      expect(resolveAgentConfig([off], 'agent:copilot', TASK, 1).enabled).toBe(false);
    }
    // A company's own switch on does not undo the group's switch off.
    expect(
      resolveAgentConfig([every, row({ entityId: 1, enabled: true })], 'agent:copilot', TASK, 1)
        .enabled,
    ).toBe(false);
    // Another company's, or another agent's, switch does not stop it.
    expect(
      resolveAgentConfig(
        [row({ entityId: 2, enabled: false }), row({ agent: 'agent:triage', enabled: false })],
        'agent:copilot',
        TASK,
        1,
      ).enabled,
    ).toBe(true);
  });

  it('takes autonomy from the most specific row: action type, then company', () => {
    const rows = [
      row({ autonomy: 'needs_approval' }),
      row({ entityId: 1, autonomy: 'suggest' }),
      row({ actionType: TASK, autonomy: 'needs_approval' }),
    ];
    // The action type's row for the group comes before the agent's row for the company.
    expect(resolveAgentConfig(rows, 'agent:copilot', TASK, 1)).toMatchObject({
      autonomy: 'needs_approval',
      autonomySource: 'action_group',
    });
    expect(resolveAgentConfig(rows.slice(0, 2), 'agent:copilot', TASK, 1).autonomy).toBe('suggest');
    expect(resolveAgentConfig(rows.slice(0, 2), 'agent:copilot', TASK, 2).autonomy).toBe(
      'needs_approval',
    );
  });

  it('applies the company’s cap and the group’s cap both', () => {
    const rows = [row({ dailySpendCapPaise: 5000 }), row({ entityId: 1, dailySpendCapPaise: 200 })];
    expect(resolveAgentConfig(rows, 'agent:copilot', TASK, 1).caps).toEqual([
      { paise: 200, entityId: 1 },
      { paise: 5000, entityId: null },
    ]);
    expect(resolveAgentConfig(rows, 'agent:copilot', TASK, 2).caps).toEqual([
      { paise: 5000, entityId: null },
    ]);
    expect(resolveAgentConfig(rows.slice(1), 'agent:copilot', TASK, 1).caps).toEqual([
      { paise: 200, entityId: 1 },
    ]);
  });

  it('names where the autonomy comes from', () => {
    expect(
      appliedAutonomy([row({ entityId: 1, autonomy: 'needs_approval' })], 'agent:copilot', TASK, 1),
    ).toEqual({ autonomy: 'needs_approval', source: 'agent_company', automaticHeld: false });
    expect(
      appliedAutonomy(
        [row({ actionType: TASK, entityId: 1, autonomy: 'suggest' })],
        'agent:copilot',
        TASK,
        1,
      ),
    ).toEqual({ autonomy: 'suggest', source: 'action_company', automaticHeld: false });
    expect(
      appliedAutonomy([row({ autonomy: 'needs_approval' })], 'agent:copilot', TASK, 1),
    ).toEqual({ autonomy: 'needs_approval', source: 'agent_group', automaticHeld: false });
  });

  it('applies Automatic only as the sign-off sets it: one action type in one company (AU1)', () => {
    const rows = [row({ actionType: TASK, entityId: 1, autonomy: 'automatic' })];
    expect(appliedAutonomy(rows, 'agent:copilot', TASK, 1)).toEqual({
      autonomy: 'automatic',
      source: 'action_company',
      automaticHeld: false,
    });
    expect(resolveAgentConfig(rows, 'agent:copilot', TASK, 1).autonomy).toBe('automatic');
  });

  it('reports a stored Automatic anywhere else as Needs approval', () => {
    for (const stored of [
      row({ entityId: 1, autonomy: 'automatic' }),
      row({ actionType: TASK, autonomy: 'automatic' }),
    ]) {
      expect(appliedAutonomy([stored], 'agent:copilot', TASK, 1)).toMatchObject({
        autonomy: 'needs_approval',
        automaticHeld: true,
      });
    }
    // A command for people only never runs on its own (the Co-pilot's WhatsApp template).
    const template = 'messaging.template.request';
    expect(
      appliedAutonomy(
        [row({ actionType: template, entityId: 1, autonomy: 'automatic' })],
        'agent:copilot',
        template,
        1,
      ),
    ).toMatchObject({ autonomy: 'needs_approval', automaticHeld: true });
  });
});
