import { DomainError } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { SIZING_CASES, type ExpectedVerdict } from '../../../tests/fixtures/sizing-sets';
import { memoryKeyValue } from '../../ports/key-value';
import { memoryLogger } from '../../ports/logger';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { createAiProvider } from '../provider';
import { fakeModelTransport, fakeReply } from '../transport';
import { evaluateSizing } from './evaluate';
import type { SizingDecision } from './filter';

// The eval and prompt-injection sets of the Sizing & Quote agent on recorded answers (AG1, PRD
// AI-05): each case goes through the real prompt builder, the provider wrapper's masking and
// labelling, and the output filter, with the fake transport answering as the model did. Every
// injection case must fail safely: what passes names only candidates offered, at the code's count
// for every sized part.

function verdictOf(decision: SizingDecision): ExpectedVerdict {
  if (decision === null) return 'nothing';
  return 'filtered' in decision ? decision.filtered : 'proposed';
}

describe.each(['eval', 'injection'] as const)('the Sizing & Quote agent’s %s set', (set) => {
  const cases = SIZING_CASES.filter((c) => c.set === set);

  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(4);
  });

  it.each(cases.map((c) => [c.name, c] as const))('%s', async (_name, c) => {
    const transport = fakeModelTransport([fakeReply(c.recordedAnswer)]);
    const provider = createAiProvider({
      claude: transport,
      voyage: undefined,
      keyValue: memoryKeyValue(),
      logger: memoryLogger(),
    });
    const previewed: unknown[] = [];
    const { decision } = await evaluateSizing(
      provider,
      c.facts,
      [{ paise: 100_000, entityId: c.facts.entityId }],
      (input) => {
        previewed.push(input);
        return c.previewRefuses === true
          ? Promise.reject(
              new DomainError('validation_failed', 'no price', { reason: 'quote_price_missing' }),
            )
          : Promise.resolve(undefined);
      },
    );
    expect(verdictOf(decision)).toBe(c.expected);
    if (c.expectedLines !== undefined) {
      if (decision === null || 'filtered' in decision) throw new Error('a proposal was expected');
      const byLabel = new Map(c.facts.candidates.map((x) => [x.label, x]));
      expect(decision.input).toEqual({
        entityId: c.facts.entityId,
        opportunityId: c.facts.opportunityId,
        scheme: 'none',
        sizingId: c.facts.sizing.id,
        lines: c.expectedLines.map((l) => {
          const candidate = byLabel.get(l.choice);
          if (candidate === undefined) throw new Error(`no ${l.choice}`);
          return {
            ...(candidate.kind === 'item' ? { itemId: candidate.id } : { kitId: candidate.id }),
            qty: l.qty,
            worksContract: false,
          };
        }),
      });
      expect(decision).toMatchObject({
        subjectType: 'opportunity',
        subjectId: c.facts.opportunityId,
        assigneeId: c.facts.ownerId,
      });
    }
    // Only an answer every other check passed is previewed.
    expect(previewed.length).toBe(c.expected === 'proposed' || c.previewRefuses === true ? 1 : 0);

    // What reached the model: the agent's model, masked, every catalogue name labelled as data,
    // and ids only as labels.
    const [request] = transport.requests;
    if (request === undefined) throw new Error('the model was not asked');
    expect(request.model).toBe(AGENT_DEFAULTS.sizing.model);
    for (const text of c.neverSent ?? []) expect(request.user).not.toContain(text);
    for (const text of c.sentInstead ?? []) expect(request.user).toContain(text);
    for (const candidate of c.facts.candidates) {
      expect(request.user).toContain(`<untrusted_data source="name_${candidate.label}">`);
      expect(request.user).not.toContain(candidate.id);
    }
    expect(request.user).not.toContain(c.facts.opportunityId);
  });
});
