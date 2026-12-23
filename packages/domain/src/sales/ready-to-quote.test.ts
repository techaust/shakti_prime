import {
  SizingDto,
  type PumpSizingInputs,
  type QuoteGap,
  type Segment,
  type SizingKind,
} from '@shakti/contracts';
import { principalFor } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { quoteSizingFacts } from '../sizing/quote-facts';
import { SIZING_ENGINE_VERSION, sizePump, sizeRooftop, type ChosenPump } from '../sizing/size';
import { transition } from '../state-machines/define-machine';
import { quoteMachine, quoteValidUntil } from '../state-machines/machines/quote';
import { atQualified, quoteReadiness, type QuoteReadinessFacts } from './ready-to-quote';

const NOW = new Date('2026-12-23T06:00:00.000Z');
const PUMP = '01990000-0000-7000-8000-00000000d001';
const TIER = '01990000-0000-7000-8000-00000000d002';
const LIST = '01990000-0000-7000-8000-00000000d003';

const SEGMENTS: readonly Segment[] = [
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
  'dealer_wholesale',
];

const GOOD_SIZE = { engineVersion: SIZING_ENGINE_VERSION, inBounds: true, itemId: PUMP };

/** A farmer's lead with everything a quote needs. */
const lead = (over: Partial<QuoteReadinessFacts> = {}): QuoteReadinessFacts => ({
  state: 'open',
  archivedAt: null,
  segment: 'farmer_pumps',
  stagePosition: 3,
  qualifiedPosition: 3,
  quotes: [],
  size: GOOD_SIZE,
  pumpAvailable: true,
  tierId: TIER,
  priceListId: LIST,
  ...over,
});
const readiness = (over: Partial<QuoteReadinessFacts> = {}, now = NOW) =>
  quoteReadiness(lead(over), now);
const missing = (...gaps: QuoteGap[]) => ({ state: 'missing', gaps });

describe('a lead that is ready to quote', () => {
  it('is an open lead at Qualified or past it, sized and priced, with no quote standing', () => {
    expect(readiness()).toEqual({ state: 'ready' });
    expect(readiness({ stagePosition: 5 })).toEqual({ state: 'ready' });
  });

  it('is never a closed or an archived one, or one set to follow up later', () => {
    for (const state of ['won', 'lost'] as const) {
      expect(readiness({ state })).toEqual({ state: 'closed' });
    }
    expect(readiness({ state: 'nurture' })).toEqual({ state: 'later' });
    for (const state of ['open', 'nurture'] as const) {
      expect(readiness({ state, archivedAt: NOW })).toEqual({ state: 'closed' });
    }
  });

  it('is not one whose quote stands, a draft included', () => {
    const later = new Date(NOW.getTime() + 60_000);
    for (const state of ['draft', 'sent', 'accepted']) {
      expect(readiness({ quotes: [{ state, validUntil: later }] })).toEqual({ state: 'quoted' });
    }
    // An accepted quote stands past its day.
    expect(
      readiness({ quotes: [{ state: 'accepted', validUntil: new Date(NOW.getTime() - 1) }] }),
    ).toEqual({ state: 'quoted' });
    // One that stands among older ones that do not is enough.
    expect(
      readiness({
        quotes: [
          { state: 'withdrawn', validUntil: later },
          { state: 'sent', validUntil: later },
        ],
      }),
    ).toEqual({ state: 'quoted' });
  });

  it('is one whose quotes were withdrawn, replaced or ran out', () => {
    const later = new Date(NOW.getTime() + 60_000);
    for (const state of ['withdrawn', 'superseded', 'expired']) {
      expect(readiness({ quotes: [{ state, validUntil: later }] })).toEqual({ state: 'ready' });
    }
  });

  it('is quoted to the last instant of the quote’s last day, and ready from the next', () => {
    const validUntil = quoteValidUntil(NOW);
    const quotes = [{ state: 'sent', validUntil }];
    expect(readiness({ quotes }, validUntil)).toEqual({ state: 'quoted' });
    // Before the daily job has marked the quote as run out.
    expect(readiness({ quotes }, new Date(validUntil.getTime() + 1))).toEqual({ state: 'ready' });
  });

  it('is never one before Qualified, or in a pipeline with no live Qualified stage', () => {
    expect(readiness({ stagePosition: 2 })).toEqual({ state: 'too_early' });
    expect(readiness({ qualifiedPosition: null, stagePosition: 9 })).toEqual({
      state: 'too_early',
    });
    expect(atQualified({ stagePosition: 3, qualifiedPosition: 3 })).toBe(true);
    expect(atQualified({ stagePosition: 2, qualifiedPosition: 3 })).toBe(false);
    expect(atQualified({ stagePosition: 9, qualifiedPosition: null })).toBe(false);
  });

  it('names what the size lacks', () => {
    expect(readiness({ size: null })).toEqual(missing('size_missing'));
    expect(readiness({ size: { ...GOOD_SIZE, engineVersion: '1' } })).toEqual(missing('size_old'));
    expect(readiness({ size: { ...GOOD_SIZE, inBounds: false } })).toEqual(
      missing('size_out_of_bounds'),
    );
    expect(readiness({ size: { ...GOOD_SIZE, itemId: null } })).toEqual(missing('pump_not_chosen'));
  });

  it('asks a size of pumps and home rooftop alone, and a chosen pump of pumps alone', () => {
    const none = (segment: Segment) => readiness({ segment, size: null });
    expect(none('farmer_pumps')).toEqual(missing('size_missing'));
    expect(none('residential_rooftop')).toEqual(missing('size_missing'));
    expect(none('commercial_epc')).toEqual({ state: 'ready' });
    expect(none('dealer_wholesale')).toEqual({ state: 'ready' });
    expect(
      readiness({ segment: 'residential_rooftop', size: { ...GOOD_SIZE, itemId: null } }),
    ).toEqual({ state: 'ready' });
  });

  it('names a sized pump that cannot be sold now, once the size itself holds', () => {
    const off = { pumpAvailable: false };
    expect(readiness(off)).toEqual(missing('pump_unavailable'));
    // A size to be made again names its own gap alone: the next one may choose another pump.
    expect(readiness({ ...off, size: null })).toEqual(missing('size_missing'));
    expect(readiness({ ...off, size: { ...GOOD_SIZE, engineVersion: '1' } })).toEqual(
      missing('size_old'),
    );
    expect(readiness({ ...off, size: { ...GOOD_SIZE, inBounds: false } })).toEqual(
      missing('size_out_of_bounds'),
    );
    expect(readiness({ ...off, size: { ...GOOD_SIZE, itemId: null } })).toEqual(
      missing('pump_not_chosen'),
    );
    expect(readiness({ ...off, priceListId: null })).toEqual(
      missing('pump_unavailable', 'price_list_missing'),
    );
    // Other work is quoted with whatever the list holds.
    for (const segment of ['residential_rooftop', 'commercial_epc', 'dealer_wholesale'] as const) {
      expect(readiness({ ...off, segment }), segment).toEqual({ state: 'ready' });
    }
  });

  it('names a customer with no tier, and a tier with no list in use', () => {
    expect(readiness({ tierId: null, priceListId: null })).toEqual(missing('price_tier_missing'));
    expect(readiness({ priceListId: null })).toEqual(missing('price_list_missing'));
  });

  it('names both gaps of a lead with two, the size first', () => {
    expect(readiness({ size: null, tierId: null, priceListId: null })).toEqual(
      missing('size_missing', 'price_tier_missing'),
    );
    expect(readiness({ size: { ...GOOD_SIZE, itemId: null }, priceListId: null })).toEqual(
      missing('pump_not_chosen', 'price_list_missing'),
    );
  });

  it('answers the first row of the rule that fails, in its order', () => {
    const all = {
      state: 'lost',
      quotes: [{ state: 'accepted', validUntil: NOW }],
      stagePosition: 1,
      size: null,
      tierId: null,
      priceListId: null,
    } as const;
    expect(readiness(all)).toEqual({ state: 'closed' });
    expect(readiness({ ...all, state: 'open' })).toEqual({ state: 'quoted' });
    expect(readiness({ ...all, state: 'open', quotes: [] })).toEqual({ state: 'too_early' });
  });
});

// The rule against the command's own guards. Pump P delivers the flow the lead was sized for; pump
// Q's one-point curve does not reach it, so a size checked against Q is out of bounds.
const PUMP_INPUTS: PumpSizingInputs = {
  pumpType: 'submersible',
  drive: 'solar',
  pipeMaterial: 'hdpe',
  staticLevelM: 30,
  drawdownM: 5,
  deliveryHeightM: 2,
  pipeLengthM: 50,
  pipeInnerDiameterMm: 50,
  flowLph: 18_000,
};
const GOOD_PUMP: ChosenPump = {
  curve: [
    { headM: 30, flowLph: 20_000 },
    { headM: 50, flowLph: 16_000 },
  ],
  ratedHp: 7.5,
};
const WEAK_PUMP: ChosenPump = { curve: [{ headM: 30, flowLph: 100 }], ratedHp: 1 };

const stored = {
  id: '01990000-0000-7000-8000-00000000d010',
  entityId: 1,
  opportunityId: '01990000-0000-7000-8000-00000000d011',
  siteId: null,
  engineVersion: SIZING_ENGINE_VERSION,
  createdAt: NOW.toISOString(),
};
const pumpSize = (pump: ChosenPump | null) => {
  const { result, ...bounds } = sizePump(PUMP_INPUTS, pump);
  return SizingDto.parse({
    ...stored,
    kind: 'pump',
    itemId: pump === null ? null : PUMP,
    inputs: PUMP_INPUTS,
    result,
    ...bounds,
  });
};
const rooftopSize = (roofAreaSqm: number) => {
  const inputs = { monthlyUnitsKwh: 300, roofAreaSqm, sanctionedLoadKw: 5 };
  const { result, ...bounds } = sizeRooftop(inputs);
  return SizingDto.parse({ ...stored, kind: 'rooftop', itemId: null, inputs, result, ...bounds });
};
const old = (kind: SizingKind) => ({
  stale: true as const,
  id: stored.id,
  entityId: 1,
  opportunityId: stored.opportunityId,
  kind,
  engineVersion: '1',
  createdAt: stored.createdAt,
});
const SIZES = {
  none: null,
  'an old pump size': old('pump'),
  'an old rooftop size': old('rooftop'),
  'a good pump size': pumpSize(GOOD_PUMP),
  'a pump size out of bounds': pumpSize(WEAK_PUMP),
  'a pump size with no pump chosen': pumpSize(null),
  'a good rooftop size': rooftopSize(40),
  'a rooftop size out of bounds': rooftopSize(1),
};
/**
 * The guard's reason that goes with each gap. A pump that cannot be sold is refused at its line,
 * past the guards (`quote-readiness.test.ts` runs the command itself).
 */
const REASON: Record<Exclude<QuoteGap, 'pump_unavailable'>, string> = {
  size_missing: 'sizing_incomplete',
  size_old: 'sizing_incomplete',
  size_out_of_bounds: 'sizing_incomplete',
  pump_not_chosen: 'pump_curve_out_of_bounds',
  price_tier_missing: 'quote_tier_missing',
  price_list_missing: 'quote_price_list_missing',
};
const NEEDED: Partial<Record<Segment, SizingKind>> = {
  farmer_pumps: 'pump',
  residential_rooftop: 'rooftop',
};

describe('the rule and the guards of sales.quote.create', () => {
  const seller = principalFor('tele_caller_lc', [1]);

  it('the made-up sizes are what they are named', () => {
    expect(SIZES['a good pump size'].inBounds).toBe(true);
    expect(SIZES['a pump size out of bounds'].inBounds).toBe(false);
    expect(SIZES['a pump size with no pump chosen'].inBounds).toBe(true);
    expect(SIZES['a good rooftop size'].inBounds).toBe(true);
    expect(SIZES['a rooftop size out of bounds'].inBounds).toBe(false);
  });

  for (const segment of SEGMENTS) {
    for (const [name, sizing] of Object.entries(SIZES)) {
      // A read asks the newest size of the kind the work needs, so the other kind is never handed
      // to a lead that needs one.
      const needed = NEEDED[segment];
      if (sizing !== null && needed !== undefined && sizing.kind !== needed) continue;
      for (const [tierId, priceListId] of [
        [TIER, LIST],
        [TIER, null],
        [null, null],
      ] as const) {
        const prices =
          tierId === null ? 'no tier' : priceListId === null ? 'a tier with no list' : 'a list';
        it(`agree for ${segment}, ${name} and ${prices}`, () => {
          const answer = quoteReadiness(
            lead({
              segment,
              tierId,
              priceListId,
              size:
                sizing === null
                  ? null
                  : 'stale' in sizing
                    ? { engineVersion: sizing.engineVersion, inBounds: true, itemId: PUMP }
                    : sizing,
            }),
            NOW,
          );
          // Lines that fit the size: the pump it was checked against, no panels, no scheme.
          const facts = quoteSizingFacts(sizing, {
            segment,
            quotedPumpItemId: PUMP,
            moduleLines: [],
            scheme: 'none',
            systemKwp: 0,
          });
          const create = () =>
            transition(
              quoteMachine,
              {
                state: null,
                segment,
                tierId,
                priceListId,
                ...facts,
                pdfFileId: null,
                validUntil: null,
              },
              'create',
              { actor: { kind: 'principal', principal: seller }, now: NOW, params: {} },
            );
          if (answer.state === 'ready') {
            expect(create).not.toThrow();
            return;
          }
          if (answer.state !== 'missing') throw new Error(`the lead is ${answer.state}`);
          let reason: unknown;
          try {
            create();
          } catch (e) {
            reason = (e as { details?: { reason?: unknown } }).details?.reason;
          }
          // The command asks for the tier and the list before the size, and the rule names them last.
          const last = answer.gaps.at(-1);
          expect(last).not.toBe('pump_unavailable');
          expect(reason).toBe(
            last === undefined || last === 'pump_unavailable' ? 'no gap named' : REASON[last],
          );
        });
      }
    }
  }
});
