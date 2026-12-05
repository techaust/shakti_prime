import { describe, expect, it } from 'vitest';
import {
  gridPumpFacts,
  OWNER_ID,
  rooftopFacts,
  solarPumpFacts,
} from '../../../tests/fixtures/sizing-sets';
import { AGENT_DEFAULTS } from '../agent-defaults';
import { buildSizingPrompt, SIZING_SYSTEM } from './prompt';

// The Sizing & Quote agent's prompt (AG1, design point 3): the sizing in figures, the candidates by
// label with their category, specifications and availability, every name as untrusted data, and
// no id, price, cost, rate, stock count or customer detail.

describe('buildSizingPrompt', () => {
  it('names the agent’s model, effort and answer length, and is the same for the same facts', () => {
    const prompt = buildSizingPrompt(solarPumpFacts());
    expect(prompt).toMatchObject({
      model: AGENT_DEFAULTS.sizing.model,
      effort: AGENT_DEFAULTS.sizing.effort,
      maxTokens: AGENT_DEFAULTS.sizing.maxTokens,
      system: SIZING_SYSTEM,
    });
    expect(buildSizingPrompt(solarPumpFacts())).toEqual(prompt);
  });

  it('gives a pump sizing in figures and the parts the code sized', () => {
    const { question } = buildSizingPrompt(solarPumpFacts());
    expect(question).toContain('a submersible pump driven by a solar array:');
    expect(question).toContain('total head: 40.41 m; flow needed: 18000 litres an hour');
    expect(question).toContain('power needed: 5.31 HP, rated 7.5 HP');
    expect(question).toContain('pipe length: 60 m');
    expect(question).toContain('solar array: 10 modules of 540 Wp, 5.4 kWp');
    expect(question).toContain(
      'the chosen pump: hp 7.5, kw 5.5, phase three, pumpType submersible',
    );
    expect(question).toContain('Sized parts to fill: pump (quantity 1); modules (10 in all).');
    expect(buildSizingPrompt(gridPumpFacts()).question).toContain(
      'Sized parts to fill: pump (quantity 1).',
    );
  });

  it('gives a rooftop sizing in figures', () => {
    const { question } = buildSizingPrompt(rooftopFacts());
    expect(question).toContain('recommended size: 2.7 kWp');
    expect(question).toContain('modules: 5 of 540 Wp');
    expect(question).toContain('size set by: need');
    expect(question).toContain('Sized parts to fill: modules (5 in all).');
  });

  it('lists each candidate by label with its part, figures and availability, never its id', () => {
    const facts = solarPumpFacts();
    const { question, untrusted } = buildSizingPrompt(facts);
    expect(question).toContain('- C1: pump, sold by nos, hp 7.5');
    expect(question).toContain('sized part: pump, quantity 1; covered');
    expect(question).toContain(
      '- C2: kit of 1 pump, 10 solar_module; sized part: pump and modules, quantity 1; covered',
    );
    expect(question).toContain('sized part: modules, quantity 10; short, expected 2026-12-10');
    // A specification typed as words goes with the name, as untrusted data.
    expect(question).not.toContain('GI');
    expect(untrusted).toContainEqual({
      source: 'name_C5',
      text: 'Ground mount structure; material: GI',
    });
    expect(untrusted).toContainEqual({
      source: 'chosen_pump_name',
      text: 'Submersible pump 7.5 HP',
    });
    const sent = JSON.stringify([question, untrusted]);
    for (const c of facts.candidates) expect(sent).not.toContain(c.id);
    expect(sent).not.toContain(OWNER_ID);
    expect(sent).not.toContain(facts.opportunityId);
    expect(sent).not.toContain(facts.sizing.id);
  });

  it('holds no price, amount, cost, rate or count of stock', () => {
    const { question } = buildSizingPrompt(solarPumpFacts());
    expect(question).not.toMatch(
      /₹|\brs\b|rupee|price|\bcosts?\b|\brates?\b|margin|discount|free stock/i,
    );
  });
});
