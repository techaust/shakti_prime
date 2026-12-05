import {
  AGENT_MATRIX,
  AGENT_PRINCIPAL_IDS,
  CONCIERGE_ACTION_TYPES,
  hasGrant,
  ORCHESTRATOR_ACTION_TYPES,
  SYSTEM_WORKERS_PRINCIPAL_ID,
  TRIAGE_ACTION_TYPES,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  AGENT_ACTION_TYPES,
  applyEdits,
  automaticAvailable,
  automaticEarned,
  editableFields,
  isShadowOnly,
  personOnly,
  startingAutonomy,
  summaryFields,
  wasEdited,
  withAssignee,
} from './action-types';
import { AGENT_DEFAULTS } from './agent-defaults';
import { REVERSALS } from './reversals';
import { getCommand } from '../command/registry';

// The actions an agent may propose or take: each runs a command the agent may run itself, or a
// command for people only that runs on a person's approval as that person (the Co-pilot's
// WhatsApp template), and a person may change only the fields its type names.

describe('AGENT_ACTION_TYPES', () => {
  it('names each type by its command, or as a shadow-only kind, open to agents that hold its permissions', () => {
    for (const [name, type] of Object.entries(AGENT_ACTION_TYPES)) {
      expect(type.name).toBe(name);
      if (type.command !== undefined) {
        expect(type.command.name).toBe(name);
        // A command for people only runs on approval, as the person: the Co-pilot's WhatsApp
        // template, the Concierge's reply and the Orchestrator's request for documents (AG2).
        expect({ name, personOnly: personOnly(type) }).toEqual({
          name,
          personOnly:
            name === 'messaging.template.request' ||
            name === 'messaging.reply.send' ||
            name === ORCHESTRATOR_ACTION_TYPES.documents,
        });
        expect(type.command.permission).toBe(type.requirements[0].permission);
        // AG2: the Orchestrator's visit takes J5's input without a reason to save over a clash.
        if (name === ORCHESTRATOR_ACTION_TYPES.visit)
          expect(type.input).not.toBe(type.command.input);
        else if (type.actionIdKey === undefined) expect(type.input).toBe(type.command.input);
        // The proposal never names the draft, which the approval adds (the Concierge's reply).
        else expect(type.input).not.toBe(type.command.input);
      }
      expect(type.agents.length).toBeGreaterThan(0);
      for (const agent of type.agents) {
        for (const r of type.requirements) {
          const holds = hasGrant(AGENT_MATRIX[agent], r.permission, r.minScope);
          expect({ agent, name, permission: r.permission, holds }).toEqual({
            agent,
            name,
            permission: r.permission,
            holds: true,
          });
        }
      }
    }
  });

  it('gives the Triage agent its four kinds, the pipeline and score in Shadow only', () => {
    const triage = Object.values(AGENT_ACTION_TYPES).filter((t) =>
      t.agents.includes('agent:triage'),
    );
    expect(triage.map((t) => t.name).sort()).toEqual(Object.values(TRIAGE_ACTION_TYPES).sort());
    expect(isShadowOnly(TRIAGE_ACTION_TYPES.pipeline)).toBe(true);
    expect(isShadowOnly(TRIAGE_ACTION_TYPES.score)).toBe(true);
    expect(isShadowOnly(TRIAGE_ACTION_TYPES.assignee)).toBe(false);
    expect(isShadowOnly(TRIAGE_ACTION_TYPES.duplicate)).toBe(false);
    expect(isShadowOnly('crm.task.create')).toBe(false);
    expect(isShadowOnly('no.such.type')).toBe(false);
  });

  it('gives the Concierge its reply, qualification and callback, each running a command', () => {
    const concierge = Object.values(AGENT_ACTION_TYPES).filter((t) =>
      t.agents.includes('agent:concierge'),
    );
    expect(concierge.map((t) => t.name).sort()).toEqual(
      Object.values(CONCIERGE_ACTION_TYPES).sort(),
    );
    for (const t of concierge) expect(isShadowOnly(t.name)).toBe(false);
  });

  it('takes the Concierge reply as proposed, never naming its draft, which the approval adds', () => {
    const reply = AGENT_ACTION_TYPES[CONCIERGE_ACTION_TYPES.reply];
    if (reply?.command === undefined) throw new Error('the reply runs a command');
    const proposal = {
      entityId: 1,
      threadId: '01990000-0000-7000-8000-0000000000a1',
      accountId: '01990000-0000-7000-8000-0000000000a2',
      body: 'Thank you for writing to us.',
    };
    const draft = '01990000-0000-7000-8000-0000000000a3';
    expect(reply.input.safeParse(proposal).success).toBe(true);
    expect(reply.input.safeParse({ ...proposal, draftedByAgentActionId: draft }).success).toBe(
      false,
    );
    expect(reply.actionIdKey).toBe('draftedByAgentActionId');
    expect(
      reply.command.input.safeParse({ ...proposal, draftedByAgentActionId: draft }).success,
    ).toBe(true);
    expect(reply.input.safeParse({ ...proposal, body: 'x'.repeat(601) }).success).toBe(false);
    // A person may change only the words.
    expect(applyEdits(reply, proposal, { body: ' Thank you. ' }).body).toBe('Thank you.');
    expect(() => applyEdits(reply, proposal, { threadId: draft })).toThrow();
    expect(() => applyEdits(reply, proposal, { draftedByAgentActionId: draft })).toThrow();
  });

  it('gives the Orchestrator its visit, documents and alert, each about a project (AG2)', () => {
    const orchestrator = Object.values(AGENT_ACTION_TYPES).filter((t) =>
      t.agents.includes('agent:orchestrator'),
    );
    expect(orchestrator.map((t) => t.name).sort()).toEqual(
      Object.values(ORCHESTRATOR_ACTION_TYPES).sort(),
    );
    for (const t of orchestrator) {
      expect(t.subjectType).toBe('project');
      expect(t.subjectKey).toBe('projectId');
      expect(isShadowOnly(t.name)).toBe(false);
    }
    const visit = AGENT_ACTION_TYPES[ORCHESTRATOR_ACTION_TYPES.visit];
    if (visit === undefined) throw new Error('the visit is an action type');
    // The engineer or crew is read-only; the start and end may be moved before approving.
    expect(visit.summary.map((f) => f.name)).toEqual(['engineerId', 'crewId']);
    expect(visit.editable.map((f) => f.name)).toEqual(['startsAt', 'endsAt']);
    expect(() => applyEdits(visit, {}, { engineerId: 'x' })).toThrow();
    // The documents request is never taken on the agent's own; the visit and the alert may be.
    const documents = AGENT_ACTION_TYPES[ORCHESTRATOR_ACTION_TYPES.documents];
    const sla = AGENT_ACTION_TYPES[ORCHESTRATOR_ACTION_TYPES.sla];
    if (documents === undefined || sla === undefined) throw new Error('missing action types');
    expect(automaticAvailable(documents)).toBe(false);
    expect(automaticAvailable(visit)).toBe(true);
    expect(automaticAvailable(sla)).toBe(true);
  });

  it('starts the Triage agent, the Caller Co-pilot, the Concierge and the Orchestrator in Shadow', () => {
    expect(startingAutonomy('agent:orchestrator')).toBe('shadow');
    expect(startingAutonomy('agent:triage')).toBe('shadow');
    expect(startingAutonomy('agent:copilot')).toBe('shadow');
    expect(startingAutonomy('agent:concierge')).toBe('shadow');
  });
});

describe('applyEdits', () => {
  const type = AGENT_ACTION_TYPES['crm.task.create'];
  if (type === undefined) throw new Error('crm.task.create is an action type');
  const input = {
    entityId: 1,
    opportunityId: 'x',
    kind: 'follow_up',
    dueAt: '2031-01-01T10:00:00.000Z',
  };

  it('changes only the editable fields', () => {
    expect(
      applyEdits(type, input, { dueAt: '2031-01-02T09:30:00+05:30', title: ' Ask again ' }),
    ).toEqual({ ...input, dueAt: '2031-01-02T04:00:00.000Z', title: 'Ask again' });
    expect(() => applyEdits(type, input, { kind: 'callback' })).toThrow(
      expect.objectContaining({
        details: expect.objectContaining({ reason: 'agent_field_not_editable' }) as unknown,
      }) as Error,
    );
    expect(() => applyEdits(type, input, { dueAt: 'tomorrow' })).toThrow();
  });

  it('takes a time only with its offset', () => {
    for (const time of ['2031-01-02T09:30', '2031-01-02T09:30:00', '2031-01-02 09:30:00Z']) {
      expect(() => applyEdits(type, input, { dueAt: time })).toThrow(
        expect.objectContaining({ code: 'validation_failed' }) as Error,
      );
    }
    expect(applyEdits(type, input, { dueAt: '2031-01-02T09:30Z' }).dueAt).toBe(
      '2031-01-02T09:30:00.000Z',
    );
  });

  it('counts an edit as one only when a field changed, times compared as instants', () => {
    const proposed = { ...input, dueAt: '2031-01-01T15:30:00+05:30', title: 'Ask' };
    // The same moment written another way, and the same note: unedited.
    const same = applyEdits(type, proposed, { dueAt: '2031-01-01T10:00:00.000Z', title: 'Ask' });
    expect(wasEdited(type, proposed, same)).toBe(false);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, {}))).toBe(false);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, { title: 'Ask again' }))).toBe(
      true,
    );
    expect(
      wasEdited(type, proposed, applyEdits(type, proposed, { dueAt: '2031-01-01T10:01:00Z' })),
    ).toBe(true);
    expect(wasEdited(type, proposed, applyEdits(type, proposed, { title: '' }))).toBe(true);
  });

  it('removes a text cleared to nothing', () => {
    expect(applyEdits(type, { ...input, title: 'Old' }, { title: '' })).toEqual(input);
  });

  it('shows the fields with their values', () => {
    expect(editableFields(type, input)).toEqual([
      { name: 'dueAt', kind: 'date_time', value: input.dueAt, maxLength: null },
      { name: 'title', kind: 'text', value: null, maxLength: 80 },
    ]);
  });
});

describe('withAssignee and summaryFields', () => {
  const type = AGENT_ACTION_TYPES['crm.task.create'];
  if (type === undefined) throw new Error('crm.task.create is an action type');
  const person = '0199e2e0-0000-7000-8000-0000000000aa';
  const input = { entityId: 1, opportunityId: 'x', kind: 'follow_up', dueAt: 'soon' };

  it('fills the person a task is for from the inbox item, or requires one', () => {
    expect(withAssignee(type, input, person)).toEqual({ ...input, assigneeId: person });
    expect(withAssignee(type, { ...input, assigneeId: person }, undefined)).toEqual({
      ...input,
      assigneeId: person,
    });
    expect(withAssignee(type, input, undefined)).toBeUndefined();
    // The task and its inbox item name different people.
    expect(
      withAssignee(type, { ...input, assigneeId: person }, AGENT_PRINCIPAL_IDS['agent:triage']),
    ).toBeUndefined();
  });

  it('never gives a task to an agent or to the workers', () => {
    for (const service of [AGENT_PRINCIPAL_IDS['agent:copilot'], SYSTEM_WORKERS_PRINCIPAL_ID]) {
      expect(withAssignee(type, input, service)).toBeUndefined();
      expect(withAssignee(type, { ...input, assigneeId: service }, undefined)).toBeUndefined();
    }
  });

  it('shows who the task is for and its kind, read-only', () => {
    expect(
      summaryFields(type, { ...input, assigneeId: person }, new Map([[person, 'Neha Saini']])),
    ).toEqual([
      { name: 'assigneeId', kind: 'person', value: person, label: 'Neha Saini' },
      { name: 'kind', kind: 'code', value: 'follow_up', label: null },
    ]);
  });
});

describe('Automatic (AU1)', () => {
  it('is open only to an action type that runs a command an agent may run, with a named undo', () => {
    const open = Object.values(AGENT_ACTION_TYPES)
      .filter((t) => automaticAvailable(t))
      .map((t) => t.name)
      .sort();
    expect(open).toEqual(Object.keys(REVERSALS).sort());
    for (const t of Object.values(AGENT_ACTION_TYPES)) {
      if (t.command === undefined || personOnly(t)) expect(automaticAvailable(t)).toBe(false);
    }
  });

  it('names each undo by a registered command for people that needs what the note asks for', () => {
    for (const [name, reversal] of Object.entries(REVERSALS)) {
      expect(AGENT_ACTION_TYPES[name]?.command).toBeDefined();
      const undo = getCommand(reversal.reversedBy);
      expect(undo.permission).toBe(reversal.requirement.permission);
      expect(undo.minScope ?? 'own').toBe(reversal.requirement.minScope);
    }
  });

  it('demotes under 90% over the last 7 days', () => {
    expect(AGENT_DEFAULTS.demotion).toEqual({ windowDays: 7, minUneditedShare: 0.9 });
  });
});

describe('the promotion rule', () => {
  it('needs 200 decisions in its window, 95% approved unedited', () => {
    const { minDecided } = AGENT_DEFAULTS.promotion;
    expect(AGENT_DEFAULTS.promotion).toMatchObject({
      minDecided: 200,
      minUneditedShare: 0.95,
      windowDays: 90,
      countedAutonomy: 'needs_approval',
    });
    expect(automaticEarned(minDecided, 190)).toBe(true);
    expect(automaticEarned(minDecided, 189)).toBe(false);
    expect(automaticEarned(minDecided - 1, minDecided - 1)).toBe(false);
    expect(automaticEarned(0, 0)).toBe(false);
  });
});
