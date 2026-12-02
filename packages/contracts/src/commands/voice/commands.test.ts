import { describe, expect, it } from 'vitest';
import {
  VOICE_COMMAND_ACTION_TYPES,
  VOICE_COMMAND_TOOLS,
  voiceCommandFromTool,
  voiceCommandToolSchema,
} from './commands';

// VC1: the tools the worker offers the model, and what a tool call may become.

describe('the Command tools', () => {
  it('are strict objects of the spoken form, without the action type or a length or pattern', () => {
    expect(voiceCommandToolSchema('crm.task.create')).toEqual({
      type: 'object',
      properties: {
        lead: { type: 'string', description: expect.any(String) as string },
        person: { type: 'string', description: expect.any(String) as string },
        kind: {
          type: 'string',
          enum: ['callback', 'follow_up'],
          description: expect.any(String) as string,
        },
        date: { type: 'string', description: expect.any(String) as string },
        time: { type: 'string', description: expect.any(String) as string },
        title: { type: 'string', description: expect.any(String) as string },
      },
      required: ['lead', 'person', 'kind', 'date', 'time'],
      additionalProperties: false,
    });
    expect(voiceCommandToolSchema('crm.opportunity.assign')).toMatchObject({
      required: ['lead', 'person'],
      additionalProperties: false,
    });
    const names = VOICE_COMMAND_ACTION_TYPES.map((t) => VOICE_COMMAND_TOOLS[t].name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('turn a call into a spoken form only for an offered tool and an input the contract takes', () => {
    const offered = ['crm.task.create'] as const;
    const input = {
      lead: 'Ramesh',
      person: 'self',
      kind: 'callback',
      date: '2097-03-10',
      time: '10:00',
    };
    expect(voiceCommandFromTool(offered, 'create_task', input)).toEqual({
      actionType: 'crm.task.create',
      ...input,
    });
    // Not offered to this person, or no such tool.
    expect(voiceCommandFromTool(offered, 'assign_lead', { lead: 'Ramesh', person: 'self' })).toBe(
      undefined,
    );
    expect(voiceCommandFromTool(offered, 'give_discount', input)).toBeUndefined();
    // An extra field, an id, an amount, another script, the action type smuggled in, no input.
    for (const bad of [
      { ...input, opportunityId: '01a00000-0000-7000-8000-000000000001' },
      { ...input, amount: 5000 },
      { ...input, lead: 'रमेश' },
      { ...input, actionType: 'crm.opportunity.assign' },
      { ...input, time: '25:00' },
      undefined,
      [input],
    ]) {
      expect(voiceCommandFromTool(offered, 'create_task', bad)).toBeUndefined();
    }
  });
});
