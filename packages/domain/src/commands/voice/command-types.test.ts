import { describe, expect, it } from 'vitest';
import { principalFor } from '@shakti/db/testing';
import { AGENT_ACTION_TYPES } from '../../ai/action-types';
import { transition } from '../../state-machines/define-machine';
import { voiceCommandMachine } from '../../state-machines/machines/voice-command';
import {
  indiaInstant,
  nameAnswers,
  VOICE_COMMAND_TYPES,
  voiceCommandTypeOf,
  voiceCommandTypesFor,
} from './command-types';

// VC1 Voice Command mode (docs/03-roadmap-appendix/phase6.md §5): the offered types, the name
// match, the day and time in India, and the machine's refusal of a late decision.

describe('VOICE_COMMAND_TYPES', () => {
  it('is each an agent action type, with that type’s command and requirements', () => {
    for (const type of Object.values(VOICE_COMMAND_TYPES)) {
      expect(type.action).toBe(AGENT_ACTION_TYPES[type.name]);
      expect(type.action.command?.name).toBe(type.name);
    }
    expect(voiceCommandTypeOf('sales.quote.create')).toBeUndefined();
    expect(voiceCommandTypeOf('crm.task.create')?.timed).toBe(true);
  });

  it('offers a person only the types their voice grants hold, never by a cost grant', () => {
    expect(voiceCommandTypesFor(principalFor('executive').permissions)).toEqual([
      'crm.task.create',
      'crm.opportunity.assign',
    ]);
    expect(voiceCommandTypesFor(principalFor('accounts').permissions)).toEqual([]);
    expect(voiceCommandTypesFor([])).toEqual([]);
  });

  it('builds a task for the speaker without naming them, and an assignment naming them', () => {
    const lead = { id: '01a00000-0000-7000-8000-000000000001', entityId: 1 };
    const dueAt = new Date('2097-03-10T04:30:00.000Z');
    const task = VOICE_COMMAND_TYPES['crm.task.create'].input(
      {
        actionType: 'crm.task.create',
        lead: 'Ramesh',
        person: 'self',
        kind: 'follow_up',
        date: '2097-03-10',
        time: '10:00',
        title: 'Ask about the pump',
      },
      { lead, person: { self: true }, dueAt },
      'speaker',
    );
    expect(task).toEqual({
      entityId: 1,
      opportunityId: lead.id,
      kind: 'follow_up',
      dueAt: dueAt.toISOString(),
      title: 'Ask about the pump',
    });
    const assignment = VOICE_COMMAND_TYPES['crm.opportunity.assign'].input(
      { actionType: 'crm.opportunity.assign', lead: 'Ramesh', person: 'self' },
      { lead, person: { self: true } },
      'speaker',
    );
    expect(assignment).toEqual({ entityId: 1, opportunityId: lead.id, ownerId: 'speaker' });
  });
});

describe('nameAnswers', () => {
  it.each([
    ['Suresh', 'Suresh Kumar', true],
    ['suresh kumar', 'Suresh Kumar', true],
    ['Suresh Kum', 'Suresh Kumar', true],
    ['Suresh Ku', 'Suresh Kumar', false],
    ['Kumar', 'Suresh Kumar', true],
    ['Sures', 'Suresh Kumar', true],
    ['Su', 'Suresh Kumar', false],
    ['Ramesh', 'Suresh Kumar', false],
    ['Suresh Patel', 'Suresh Kumar', false],
    ['Jose', 'José Fernandes', true],
    ['', 'Suresh Kumar', false],
    // Words of respect are not part of a name (the review's L1).
    ['Suresh ji', 'Suresh Kumar', true],
    ['Sharma Sahab', 'Anil Sharma', true],
    ['Mahesh bhai', 'Mahesh Patel', true],
    ['Madam Kavita', 'Kavita Rao', true],
    ['Sir', 'Suresh Kumar', false],
    ['ji', 'Suresh Kumar', false],
    ['Ramesh ji', 'Suresh Kumar', false],
    ['Bhaiya', 'Bhaiyalal Meena', true],
  ])('%s answers to %s: %s', (heard, name, answers) => {
    expect(nameAnswers(heard, name)).toBe(answers);
  });
});

describe('indiaInstant', () => {
  it('reads a day and time in India as the instant', () => {
    expect(indiaInstant('2097-03-10', '10:00')?.toISOString()).toBe('2097-03-10T04:30:00.000Z');
    expect(indiaInstant('2097-03-10', '00:15')?.toISOString()).toBe('2097-03-09T18:45:00.000Z');
  });

  it('answers nothing for a day the calendar does not have', () => {
    expect(indiaInstant('2097-02-30', '10:00')).toBeUndefined();
    expect(indiaInstant('2097-02-29', '10:00')).toBeUndefined();
    expect(indiaInstant('2096-02-29', '10:00')?.toISOString()).toBe('2096-02-29T04:30:00.000Z');
  });
});

describe('the voice_command machine', () => {
  const actor = { kind: 'principal' as const, principal: principalFor('executive', [1]) };
  const now = new Date('2097-03-10T04:30:00.000Z');

  it('decides a proposal before it expires, and refuses one after', () => {
    const open = { state: 'proposed' as const, expiresAt: new Date(now.getTime() + 60_000) };
    expect(transition(voiceCommandMachine, open, 'confirm', { actor, now, params: {} }).to).toBe(
      'confirmed',
    );
    const late = { state: 'proposed' as const, expiresAt: now };
    expect(() =>
      transition(voiceCommandMachine, late, 'discard', { actor, now, params: {} }),
    ).toThrow(
      expect.objectContaining({ code: 'conflict', details: { reason: 'voice_command_expired' } }),
    );
  });

  it('refuses a decision on a decided proposal, and a person without voice.use', () => {
    const decided = { state: 'confirmed' as const, expiresAt: new Date(now.getTime() + 60_000) };
    expect(() =>
      transition(voiceCommandMachine, decided, 'discard', { actor, now, params: {} }),
    ).toThrow(
      expect.objectContaining({
        code: 'conflict',
        details: {
          reason: 'voice_command_transition_not_allowed',
          state: 'confirmed',
          event: 'discard',
        },
      }),
    );
    const caller = { kind: 'principal' as const, principal: principalFor('tele_caller_cc', [1]) };
    const open = { state: 'proposed' as const, expiresAt: new Date(now.getTime() + 60_000) };
    expect(() =>
      transition(voiceCommandMachine, open, 'confirm', { actor: caller, now, params: {} }),
    ).toThrow(expect.objectContaining({ code: 'forbidden' }));
  });
});
