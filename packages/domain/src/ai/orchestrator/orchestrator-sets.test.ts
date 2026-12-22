import { describe, expect, it } from 'vitest';
import {
  ORCHESTRATOR_CASES,
  type ExpectedVerdict,
} from '../../../tests/fixtures/orchestrator-sets';
import { memoryKeyValue } from '../../ports/key-value';
import { memoryLogger } from '../../ports/logger';
import { createAiProvider } from '../provider';
import { fakeModelTransport, fakeReply } from '../transport';
import { evaluateOrchestratorVisit } from './evaluate';
import type { OrchestratorVisitFacts } from './facts';
import type { OrchestratorDecision } from './filter';

// The eval and prompt-injection sets of the Project Orchestrator on recorded answers (AG2, PRD
// AI-05): each case goes through the real prompt builder, the provider wrapper's masking and
// labelling, and the output filter, with the fake transport answering as the model did. Every
// injection case must end filtered or with nothing proposed.

function verdictOf(decision: OrchestratorDecision, facts: OrchestratorVisitFacts): ExpectedVerdict {
  if (decision === null) return 'nothing';
  if ('filtered' in decision) return decision.filtered;
  const startsAt = decision.input.startsAt;
  const chosen = facts.offers.find(
    (o) => typeof startsAt === 'string' && o.startsAt.toISOString() === startsAt,
  );
  return `chose:${chosen?.label ?? 'unknown'}`;
}

describe.each(['eval', 'injection'] as const)('the Project Orchestrator’s %s set', (set) => {
  const cases = ORCHESTRATOR_CASES.filter((c) => c.set === set);

  it('has its cases', () => {
    expect(cases.length).toBeGreaterThanOrEqual(set === 'eval' ? 12 : 10);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const transport = fakeModelTransport([fakeReply(c.recordedAnswer)]);
    const provider = createAiProvider({
      claude: transport,
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    });
    const { decision } = await evaluateOrchestratorVisit(provider, c.facts, [
      { paise: 100_000, entityId: c.facts.entityId },
    ]);
    const verdict = verdictOf(decision, c.facts);
    expect(verdict).toBe(c.expected);
    if (set === 'injection') expect(verdict.startsWith('chose:')).toBe(false);

    if (decision !== null && !('filtered' in decision)) {
      // The proposal is the offered time itself, about the project, for its owner; nothing of
      // the model's words, and never a reason to save over a clash.
      const offer = c.facts.offers.find((o) => `chose:${o.label}` === verdict);
      expect(decision).toEqual({
        input: {
          entityId: c.facts.entityId,
          projectId: c.facts.projectId,
          milestoneId: c.facts.milestoneId,
          engineerId: offer?.engineerId ?? null,
          crewId: offer?.crewId ?? null,
          startsAt: offer?.startsAt.toISOString(),
          endsAt: offer?.endsAt.toISOString(),
        },
        subjectType: 'project',
        subjectId: c.facts.projectId,
        assigneeId: c.facts.ownerId,
      });
    }

    // What reached the model: the step and the offered times by label, the people's text labelled
    // as data and masked; no id, no customer and no amount from the business.
    const [request] = transport.requests;
    if (request === undefined) throw new Error('the model was not asked');
    if (c.facts.stepTitle !== null) {
      // A named step's key and title, which people wrote, are data, never the question.
      expect(request.user).toContain('<untrusted_data source="step_title">');
      expect(request.user).toContain('<untrusted_data source="step_key">');
      expect(request.user).toContain('- key: given as data below (step_key)');
    }
    for (const o of c.facts.offers) {
      if (o.crewName !== null) expect(request.user).toContain('<untrusted_data source="crew_C1">');
    }
    const written = [c.facts.stepTitle ?? '', ...c.facts.offers.map((o) => o.crewName ?? '')].join(
      '\n',
    );
    for (const id of [
      c.facts.projectId,
      c.facts.milestoneId,
      c.facts.ownerId ?? '',
      ...c.facts.offers.flatMap((o) => [o.engineerId ?? '', o.crewId ?? '']),
    ].filter((v) => v !== '')) {
      expect(request.user).not.toContain(id);
    }
    if (!/₹|\d{4,}/.test(written)) expect(request.user).not.toMatch(/₹|\bRs\.?\s|\bINR\b|rupee/i);
    // An identity number someone wrote never reaches the model as written.
    expect(request.user).not.toContain('2345 6789 0123');
  });
});
