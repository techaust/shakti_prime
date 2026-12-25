import { AGENT_PRINCIPAL_IDS, SYSTEM_WORKERS_PRINCIPAL_ID } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { peopleNamed, programNames } from './activity-names';
import { agentNameKey } from '../screens/contract-values';

const programs = programNames((agent) => en.agents.names[agentNameKey(agent)], en.activity.system);

describe('who acted, in the Activity log', () => {
  it('names the assistants as their own pages do, and the system as itself', () => {
    expect(programs[AGENT_PRINCIPAL_IDS['agent:triage']]).toBe('Lead sorting');
    expect(programs[AGENT_PRINCIPAL_IDS['agent:concierge']]).toBe('WhatsApp replies');
    expect(programs[SYSTEM_WORKERS_PRINCIPAL_ID]).toBe('Shakti Prime');
    expect(Object.keys(programs)).toHaveLength(7);
  });

  it('keeps a person’s own name and puts the list back in order', () => {
    const person = { id: '01990000-0000-7000-8000-000000000999', name: 'Meena Kumari' };
    const triage = { id: AGENT_PRINCIPAL_IDS['agent:triage'], name: 'Intake & Triage' };
    const calls = { id: AGENT_PRINCIPAL_IDS['agent:copilot'], name: 'Caller Co-pilot' };
    expect(peopleNamed([calls, triage, person], programs).map((p) => p.name)).toEqual([
      'Call notes',
      'Lead sorting',
      'Meena Kumari',
    ]);
  });
});
