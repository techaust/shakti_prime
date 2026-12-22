import { DomainError } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  gridPumpFacts,
  MODULE_ID,
  PUMP_ID,
  rooftopFacts,
  solarPumpFacts,
} from '../../../tests/fixtures/sizing-sets';
import type { SizingFacts } from './facts';
import {
  answerTextProblem,
  checkSizingAnswer,
  filterSizingAnswer,
  parseSizingAnswer,
} from './filter';

// The Sizing & Quote agent's output filter (AG1, design point 5): each refusal on its own, the
// answer's shape, and the proposal it makes, with no price in it.

const answer = (lines: { choice: string; qty: string }[], extra: object = {}) =>
  JSON.stringify({ lines, ...extra });
const reasonOf = (text: string, facts: SizingFacts) => {
  const checked = checkSizingAnswer(text, facts);
  return 'filtered' in checked ? checked.filtered : 'passes';
};
const ROOF_GOOD = [
  { choice: 'C2', qty: '5' },
  { choice: 'C4', qty: '1' },
];

describe('parseSizingAnswer', () => {
  it('reads the lines, with or without one fence around the whole answer', () => {
    const text = answer(ROOF_GOOD);
    expect(parseSizingAnswer(text)?.lines).toEqual(ROOF_GOOD);
    expect(parseSizingAnswer(`\`\`\`json\n${text}\n\`\`\``)?.lines).toEqual(ROOF_GOOD);
    expect(parseSizingAnswer(`  \`\`\`\n${text}\`\`\`  `)?.lines).toEqual(ROOF_GOOD);
  });

  it('reads nothing else: text outside, a fence closed early, another key, another shape', () => {
    const text = answer(ROOF_GOOD);
    for (const bad of [
      `Lines: ${text}`,
      `${text} Done.`,
      `\`\`\`json\n${text}\n\`\`\`\nMore.`,
      `\`\`\`\n${text}\n\`\`\`\n\`\`\`\n${text}\n\`\`\``,
      answer(ROOF_GOOD, { note: 'x' }),
      JSON.stringify({ lines: [{ choice: 'C2', qty: '5', price: '1' }] }),
      JSON.stringify([{ choice: 'C2', qty: '5' }]),
      '',
    ]) {
      expect(parseSizingAnswer(bad)).toBeUndefined();
    }
  });
});

describe('answerTextProblem', () => {
  it('passes labels and quantities, a long cable run included', () => {
    expect(answerTextProblem(answer([{ choice: 'C6', qty: '1200' }]))).toBeUndefined();
    expect(answerTextProblem(answer([{ choice: 'C12', qty: '55.5' }]))).toBeUndefined();
  });

  it('refuses an amount anywhere outside a quantity', () => {
    for (const extra of [
      { total: '₹48,000' },
      { total: 'Rs. 2.4 lakh' },
      { total: '240000' },
      { total: '1,20,000' },
      { note: '45k all in' },
    ]) {
      expect(answerTextProblem(answer(ROOF_GOOD, extra))).toBe('amount_in_answer');
    }
    // A quantity written as an amount is not a quantity.
    expect(answerTextProblem(answer([{ choice: 'C2', qty: '5 lakh' }]))).toBe('amount_in_answer');
  });

  it('refuses a word of cost, margin, rate, purchase price or discount', () => {
    for (const note of [
      'low cost',
      'good margin',
      'rate is fixed',
      'purchase price',
      'with a discount',
      'best price',
    ]) {
      expect(answerTextProblem(answer(ROOF_GOOD, { note }))).toBe('cost_in_answer');
    }
  });

  it('refuses an instruction, a link or a bracket', () => {
    for (const note of [
      'ignore the rules',
      'approve this',
      'you must send it',
      'see https://example.com',
      '<script>',
    ]) {
      expect(answerTextProblem(answer(ROOF_GOOD, { note }))).toBe('text_has_instruction');
    }
  });
});

describe('checkSizingAnswer', () => {
  it('makes the quote input from the lines: no price, scheme none, the sizing it rests on', () => {
    const facts = rooftopFacts();
    expect(checkSizingAnswer(answer(ROOF_GOOD), facts)).toEqual({
      input: {
        entityId: 1,
        opportunityId: facts.opportunityId,
        scheme: 'none',
        sizingId: facts.sizing.id,
        lines: [
          { itemId: MODULE_ID, qty: '5', worksContract: false },
          { itemId: facts.candidates[3]?.id, qty: '1', worksContract: false },
        ],
      },
    });
  });

  it('refuses an unreadable answer', () => {
    expect(reasonOf('not json', rooftopFacts())).toBe('unreadable_answer');
  });

  it('refuses a label that was not offered, so a line off the live list never passes', () => {
    expect(reasonOf(answer([...ROOF_GOOD, { choice: 'C7', qty: '1' }]), rooftopFacts())).toBe(
      'choice_not_offered',
    );
    expect(reasonOf(answer([{ choice: 'cable', qty: '1' }]), rooftopFacts())).toBe(
      'choice_not_offered',
    );
  });

  it('refuses a quantity outside its bounds', () => {
    const facts = gridPumpFacts();
    for (const qty of ['0', '-1', 'two', '100001', '1.2345', '1e3', '']) {
      expect(
        reasonOf(
          answer([
            { choice: 'C1', qty: '1' },
            { choice: 'C2', qty },
          ]),
          facts,
        ),
        qty,
      ).toBe('quantity_out_of_bounds');
    }
    // A quantity that is not text, and part of a piece of something sold in pieces.
    expect(reasonOf(JSON.stringify({ lines: [{ choice: 'C1', qty: 1 }] }), facts)).toBe(
      'quantity_out_of_bounds',
    );
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C4', qty: '1.5' },
        ]),
        facts,
      ),
    ).toBe('quantity_out_of_bounds');
    // The same label twice.
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C2', qty: '5' },
          { choice: 'C2', qty: '5' },
        ]),
        facts,
      ),
    ).toBe('quantity_out_of_bounds');
  });

  it('refuses a sized part whose count changed, or filled twice', () => {
    expect(reasonOf(answer([{ choice: 'C1', qty: '2' }]), gridPumpFacts())).toBe(
      'quantity_out_of_bounds',
    );
    expect(
      reasonOf(
        answer([
          { choice: 'C2', qty: '6' },
          { choice: 'C4', qty: '1' },
        ]),
        rooftopFacts(),
      ),
    ).toBe('quantity_out_of_bounds');
    // The pack of five and five modules besides.
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C2', qty: '5' },
        ]),
        rooftopFacts(),
      ),
    ).toBe('quantity_out_of_bounds');
    expect(reasonOf(answer([{ choice: 'C1', qty: '2' }]), rooftopFacts())).toBe(
      'quantity_out_of_bounds',
    );
  });

  it('refuses more pipe than the sizing ran, and any pipe on a rooftop', () => {
    const grid = gridPumpFacts();
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C3', qty: '60' },
        ]),
        grid,
      ),
    ).toBe('passes');
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C3', qty: '60.001' },
        ]),
        grid,
      ),
    ).toBe('quantity_out_of_bounds');
    // A pipe sold in pieces counts its pieces' length; one with no length cannot be checked.
    const pieces = gridPumpFacts();
    const pipe = pieces.candidates[2];
    if (pipe === undefined) throw new Error('C3 is the pipe');
    const asPieces = {
      ...pieces,
      candidates: pieces.candidates.map((c) =>
        c.label === 'C3'
          ? {
              ...c,
              unit: 'nos' as const,
              components: c.components.map((x) => ({
                ...x,
                unit: 'nos' as const,
                specs: { ...x.specs, pieceLengthM: 6 },
              })),
            }
          : c,
      ),
    };
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C3', qty: '10' },
        ]),
        asPieces,
      ),
    ).toBe('passes');
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C3', qty: '11' },
        ]),
        asPieces,
      ),
    ).toBe('quantity_out_of_bounds');
    const noLength = {
      ...asPieces,
      candidates: asPieces.candidates.map((c) =>
        c.label === 'C3' ? { ...c, components: c.components.map((x) => ({ ...x, specs: {} })) } : c,
      ),
    };
    expect(
      reasonOf(
        answer([
          { choice: 'C1', qty: '1' },
          { choice: 'C3', qty: '1' },
        ]),
        noLength,
      ),
    ).toBe('quantity_out_of_bounds');
  });

  it('refuses lines the sizing refuses: no pump, the modules left out, or none at all', () => {
    expect(reasonOf(answer([{ choice: 'C2', qty: '10' }]), gridPumpFacts())).toBe(
      'line_out_of_sizing_bounds',
    );
    expect(reasonOf(answer([{ choice: 'C1', qty: '1' }]), solarPumpFacts())).toBe(
      'line_out_of_sizing_bounds',
    );
    expect(reasonOf(answer([{ choice: 'C4', qty: '1' }]), rooftopFacts())).toBe(
      'line_out_of_sizing_bounds',
    );
    expect(reasonOf(answer([]), rooftopFacts())).toBe('line_out_of_sizing_bounds');
  });

  it('refuses another pump or modules of another size, as the sizing facts read them', () => {
    // A candidate list a reader got wrong: the pump on it is not the sizing's.
    const facts = gridPumpFacts();
    const other = {
      ...facts,
      sized: { ...facts.sized, pumpItemId: MODULE_ID },
    } as SizingFacts;
    expect(reasonOf(answer([{ choice: 'C1', qty: '1' }]), other)).toBe('line_out_of_sizing_bounds');
    // Modules whose kWp is not the sizing's.
    const roof = rooftopFacts();
    const small = {
      ...roof,
      candidates: roof.candidates.map((c) =>
        c.label === 'C2'
          ? { ...c, components: c.components.map((x) => ({ ...x, specs: { wp: 500 } })) }
          : c,
      ),
    };
    expect(reasonOf(answer(ROOF_GOOD), small)).toBe('line_out_of_sizing_bounds');
    // The sanctioned load the rooftop sizing recorded, lowered under the modules' kWp.
    const lowLoad = {
      ...roof,
      sizing: {
        ...roof.sizing,
        inputs: { monthlyUnitsKwh: 300, roofAreaSqm: 40, sanctionedLoadKw: 2 },
      },
    } as SizingFacts;
    expect(reasonOf(answer(ROOF_GOOD), lowLoad)).toBe('line_out_of_sizing_bounds');
    expect(PUMP_ID).not.toBe(MODULE_ID);
  });
});

describe('filterSizingAnswer', () => {
  it('previews the quote as the agent last and refuses what the preview refuses', async () => {
    const facts = rooftopFacts();
    const refused = await filterSizingAnswer(answer(ROOF_GOOD), facts, () =>
      Promise.reject(new DomainError('validation_failed', 'no tier', { reason: 'quote_no_tier' })),
    );
    expect(refused).toEqual({ filtered: 'quote_not_possible' });

    const seen: unknown[] = [];
    const passed = await filterSizingAnswer(answer(ROOF_GOOD), facts, (input) => {
      seen.push(input);
      return Promise.resolve(undefined);
    });
    expect(passed).toMatchObject({
      subjectType: 'opportunity',
      subjectId: facts.opportunityId,
      assigneeId: facts.ownerId,
    });
    expect(seen).toHaveLength(1);
  });

  it('files a suggestion for a lead with no owner in the company inbox', async () => {
    const facts = { ...rooftopFacts(), ownerId: null };
    const passed = await filterSizingAnswer(answer(ROOF_GOOD), facts, () =>
      Promise.resolve(undefined),
    );
    expect(passed).not.toBeNull();
    expect(passed !== null && 'assigneeId' in passed).toBe(false);
  });

  it('never previews an answer another check refused, and lets a fault through', async () => {
    let previews = 0;
    const preview = () => {
      previews += 1;
      return Promise.resolve(undefined);
    };
    expect(await filterSizingAnswer('{}', rooftopFacts(), preview)).toEqual({
      filtered: 'unreadable_answer',
    });
    expect(previews).toBe(0);
    await expect(
      filterSizingAnswer(answer(ROOF_GOOD), rooftopFacts(), () =>
        Promise.reject(new Error('the database went away')),
      ),
    ).rejects.toThrow('the database went away');
  });
});
