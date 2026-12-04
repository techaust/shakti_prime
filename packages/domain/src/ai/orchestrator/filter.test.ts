import {
  OrchestratorVisitProposalInput,
  RequestDocumentsInput,
  SlaAlertInput,
  type AgentFilterReason,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { baseFacts } from '../../../tests/fixtures/orchestrator-sets';
import { AGENT_ACTION_TYPES } from '../action-types';
import { filterOrchestratorAnswer } from './filter';
import { buildOrchestratorPrompt } from './prompt';

// The Orchestrator's output filter and prompt (AG2): a closed choice among the offered labels, with
// a reason code; every other answer is refused, and the prompt carries nothing of the customer and
// no amount. No proposal schema of the agent has a field for money.

const reasonOf = (text: string): AgentFilterReason | 'nothing' | 'proposed' => {
  const d = filterOrchestratorAnswer(text, baseFacts());
  if (d === null) return 'nothing';
  return 'filtered' in d ? d.filtered : 'proposed';
};
const json = (v: unknown) => JSON.stringify(v);

describe('filterOrchestratorAnswer', () => {
  it('takes one offered label with a reason that goes with it', () => {
    expect(reasonOf(json({ visit: { choice: 'S2', reason: 'shortest_trip' } }))).toBe('proposed');
    expect(reasonOf(json({ visit: { choice: 'none', reason: 'no_visit_needed' } }))).toBe(
      'nothing',
    );
    expect(reasonOf(json({ visit: { choice: 'none', reason: 'no_time_fits' } }))).toBe('nothing');
  });

  it('refuses a label it did not offer', () => {
    expect(reasonOf(json({ visit: { choice: 'S4', reason: 'shortest_trip' } }))).toBe(
      'unknown_slot',
    );
    const two = baseFacts({ offers: baseFacts().offers.slice(0, 2) });
    const d = filterOrchestratorAnswer(json({ visit: { choice: 'S3', reason: 'only_time' } }), two);
    expect(d).toEqual({ filtered: 'unknown_slot' });
  });

  it('refuses anything but the closed choice', () => {
    for (const answer of [
      'S1',
      '',
      json({ visit: { choice: 'S1' } }),
      json({ visit: { choice: 'S1', reason: 'because it is near' } }),
      json({ visit: { choice: 'S1', reason: 'shortest_trip', startsAt: '06:00' } }),
      json({ visit: { choice: 'S1', reason: 'shortest_trip' }, confirm: true }),
      json({ visit: { choice: 'E1', reason: 'shortest_trip' } }),
      json({ visit: { choice: 2, reason: 'shortest_trip' } }),
      json({ visit: { choice: 'S1', reason: 'no_visit_needed' } }),
      json({ visit: { choice: 'none', reason: 'shortest_trip' } }),
      json({ visit: null }),
    ]) {
      expect({ answer, verdict: reasonOf(answer) }).toEqual({
        answer,
        verdict: 'unreadable_answer',
      });
    }
  });

  it('builds the proposal from the offered time, never from the answer', () => {
    const facts = baseFacts();
    const d = filterOrchestratorAnswer(
      json({ visit: { choice: 'S3', reason: 'earliest_day' } }),
      facts,
    );
    const s3 = facts.offers[2];
    if (d === null || 'filtered' in d || s3 === undefined) throw new Error('expected a proposal');
    expect(d.input).toEqual({
      entityId: 1,
      projectId: facts.projectId,
      milestoneId: facts.milestoneId,
      engineerId: s3.engineerId,
      crewId: null,
      startsAt: s3.startsAt.toISOString(),
      endsAt: s3.endsAt.toISOString(),
    });
    expect(OrchestratorVisitProposalInput.safeParse(d.input).success).toBe(true);
    // No owner: for the company's inbox.
    const nobody = filterOrchestratorAnswer(
      json({ visit: { choice: 'S1', reason: 'shortest_trip' } }),
      baseFacts({ ownerId: null }),
    );
    expect(nobody !== null && !('filtered' in nobody) && nobody.assigneeId).toBe(undefined);
  });
});

describe('the visit proposal input', () => {
  it('never takes a reason to save over a clash', () => {
    const facts = baseFacts();
    const offer = facts.offers[0];
    if (offer === undefined) throw new Error('no offer');
    const input = {
      entityId: 1,
      projectId: facts.projectId,
      milestoneId: facts.milestoneId,
      engineerId: offer.engineerId,
      startsAt: offer.startsAt.toISOString(),
      endsAt: offer.endsAt.toISOString(),
    };
    expect(OrchestratorVisitProposalInput.safeParse(input).success).toBe(true);
    expect(
      OrchestratorVisitProposalInput.safeParse({ ...input, overrideReason: 'urgent' }).success,
    ).toBe(false);
    // One engineer or one crew, a start before its end, as J5 holds a visit.
    expect(OrchestratorVisitProposalInput.safeParse({ ...input, engineerId: null }).success).toBe(
      false,
    );
    expect(
      OrchestratorVisitProposalInput.safeParse({ ...input, endsAt: input.startsAt }).success,
    ).toBe(false);
  });
});

/** Every key of a zod object schema, nested objects included. */
function keysOf(schema: unknown, into: string[] = []): string[] {
  const def = (
    schema as { def?: { shape?: Record<string, unknown>; innerType?: unknown; in?: unknown } }
  ).def;
  if (def?.shape !== undefined) {
    for (const [k, v] of Object.entries(def.shape)) {
      into.push(k);
      keysOf(v, into);
    }
  }
  if (def?.innerType !== undefined) keysOf(def.innerType, into);
  if (def?.in !== undefined) keysOf(def.in, into);
  return into;
}

describe('no money in a proposal', () => {
  const MONEY = /amount|price|cost|rate|rupee|paise|total|value|margin|fee|charge/i;

  it('has no money field in any of the Orchestrator’s proposal schemas', () => {
    const schemas = { OrchestratorVisitProposalInput, RequestDocumentsInput, SlaAlertInput };
    for (const [name, schema] of Object.entries(schemas)) {
      const keys = keysOf(schema);
      expect(keys.length).toBeGreaterThan(2);
      expect({ name, money: keys.filter((k) => MONEY.test(k)) }).toEqual({ name, money: [] });
    }
    for (const type of Object.values(AGENT_ACTION_TYPES)) {
      if (!type.agents.includes('agent:orchestrator')) continue;
      expect(keysOf(type.input).filter((k) => MONEY.test(k))).toEqual([]);
    }
  });

  it('builds a prompt with no rupee sign, amount or customer field', () => {
    const prompt = buildOrchestratorPrompt(baseFacts());
    const sent = [prompt.system, prompt.question, ...prompt.untrusted.map((u) => u.text)].join(
      '\n',
    );
    expect(sent).not.toMatch(/₹|\bRs\.?\s|\bINR\b|rupee|paise/i);
    // No figure of four or more digits but a year.
    expect(sent.match(/\d{4,}/g)?.filter((n) => !/^20\d\d$/.test(n)) ?? []).toEqual([]);
    expect(sent).not.toMatch(/customer name|phone|address|village|whatsapp/i);
    expect(prompt.question).toContain('S1: ');
    expect(prompt.question).toContain('engineer E1');
    expect(prompt.question).toContain('trip 25 minutes');
  });
});
