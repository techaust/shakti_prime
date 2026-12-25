// @vitest-environment jsdom
import { newId, type LeadQualificationDto, type ScoreRuleDto } from '@shakti/contracts';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import en from '../../../messages/en.json';
import { ConvertersScreen } from '../converters/converters-screen';
import { QualificationCard } from '../leads/qualification-card';
import { ScoreForm } from '../pipelines/score-form';
import { SizingPanel } from '../sizing/sizing-panel';

// The boxes that were `type="number"`, from which the browser itself took the comma as it was
// typed: "7,5" stood in the box as 75. Now it stays as it was typed, the box says how to write it,
// and nothing is sent. A comma of thousands is sent as the number it is.

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  },
);

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

const actions = vi.hoisted(() => ({
  leadQualification: vi.fn(),
  setLeadQualification: vi.fn(),
  recordSizing: vi.fn(),
  sizingPanelData: vi.fn(),
  setScoreRules: vi.fn(),
  saveCallerProfile: vi.fn(),
}));
vi.mock('../../actions/lead-sources', () => actions);
vi.mock('../../actions/sizing', () => actions);
vi.mock('../../actions/crm-settings', () => actions);
vi.mock('../../actions/handover', () => actions);
vi.mock('../../actions/users', () => ({}));
vi.mock('../../actions/crm', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/',
}));

afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const show = async (screen: ReactNode) => {
  await mount(screen);
  await settled();
};

/** The box with this label. */
const box = (label: string): HTMLInputElement => {
  const found = [...document.querySelectorAll('label')].find((l) => l.textContent === label);
  const input = found === undefined ? null : document.getElementById(found.htmlFor);
  if (!(input instanceof HTMLInputElement)) throw new Error(`no box "${label}"`);
  return input;
};
const type = async (label: string, value: string) => {
  const input = box(label);
  await acted(() => {
    Reflect.set(HTMLInputElement.prototype, 'value', value, input);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
/** What is said is wrong with the box, by the box itself. */
const saidOf = (label: string) => {
  const input = box(label);
  const ids = input.getAttribute('aria-describedby')?.split(' ') ?? [];
  return ids
    .filter((id) => id.endsWith('-error'))
    .map((id) => document.getElementById(id)?.textContent);
};
const POINT = 'Write 7.5, with a point.';
const WHOLE = 'Write a whole number, such as 7 or 8.';
const A_NUMBER = 'Write a number, such as 1200 or 7.5.';
/** What a screen reader speaks at once, wherever the keyboard is. */
const spoken = () => [...document.querySelectorAll('[role="alert"]')].map((a) => a.textContent);

const LEAD = { entityId: 1, opportunityId: newId() };

describe('a number typed with a comma', () => {
  it('stays in the boxes of a lead’s facts, which say how to write it', async () => {
    const facts: LeadQualificationDto = {
      ...LEAD,
      pumpDepthFt: null,
      requiredHp: null,
      monthlyBillRupees: null,
      roofAreaSqFt: null,
      sanctionedLoadKw: null,
      discomConsumerNo: null,
      updatedAt: null,
    };
    actions.leadQualification.mockResolvedValue({ ok: true, data: facts });
    actions.setLeadQualification.mockResolvedValue({ ok: true, data: facts });
    await show(<QualificationCard {...LEAD} canWrite />);
    await click(button(en.qualification.edit));
    const { requiredHp, monthlyBillRupees, pumpDepthFt } = en.qualification.facts;
    await type(requiredHp, '7,5');
    await type(monthlyBillRupees, '1,25,000');
    await type(pumpDepthFt, '1,2');
    await click(button(en.qualification.save));
    expect(box(requiredHp).value).toBe('7,5');
    expect(saidOf(requiredHp)).toEqual([POINT]);
    expect(saidOf(monthlyBillRupees)).toEqual([]);
    // A depth is kept in whole feet, so no point is asked for.
    expect(saidOf(pumpDepthFt)).toEqual([WHOLE]);
    expect(document.activeElement).toBe(box(pumpDepthFt));
    expect(actions.setLeadQualification).not.toHaveBeenCalled();
    // The first box has the keyboard already as it is drawn, so its sentence is read out.
    expect(spoken()).toEqual([WHOLE]);

    // A letter or a sign is no number either, and a bill may carry the rupee's.
    await type(requiredHp, '7.5 kW');
    await type(pumpDepthFt, '0x10');
    await type(monthlyBillRupees, '1 800');
    await click(button(en.qualification.save));
    expect(saidOf(requiredHp)).toEqual([A_NUMBER]);
    expect(saidOf(pumpDepthFt)).toEqual([WHOLE]);
    expect(saidOf(monthlyBillRupees)).toEqual([WHOLE]);
    expect(actions.setLeadQualification).not.toHaveBeenCalled();
    await type(monthlyBillRupees, '₹ 1,25,000');

    await type(requiredHp, '7.5');
    await type(pumpDepthFt, '1,200');
    await click(button(en.qualification.save));
    await settled();
    expect(actions.setLeadQualification.mock.calls[0]?.[0]).toMatchObject({
      facts: { requiredHp: 7.5, monthlyBillRupees: 125000, pumpDepthFt: 1200 },
    });
  });

  it('stays in the boxes of a sizing', async () => {
    actions.sizingPanelData.mockResolvedValue({
      ok: true,
      data: { pump: null, rooftop: null, pumps: [] },
    });
    actions.recordSizing.mockResolvedValue({ ok: false, error: 'internal' });
    await show(<SizingPanel {...LEAD} canWrite initialKind="rooftop" />);
    const { monthlyUnitsKwh, roofAreaSqm, sanctionedLoadKw } = en.sizing.rooftop;
    await type(monthlyUnitsKwh, '1,200');
    await type(roofAreaSqm, '80');
    await type(sanctionedLoadKw, '7,5');
    await click(button(en.sizing.submit));
    expect(box(sanctionedLoadKw).value).toBe('7,5');
    expect(saidOf(sanctionedLoadKw)).toEqual([POINT]);
    expect(document.activeElement).toBe(box(sanctionedLoadKw));
    expect(actions.recordSizing).not.toHaveBeenCalled();
    expect(spoken()).toEqual([POINT]);

    await type(sanctionedLoadKw, '7.5 kW');
    await click(button(en.sizing.submit));
    expect(saidOf(sanctionedLoadKw)).toEqual([A_NUMBER]);
    expect(actions.recordSizing).not.toHaveBeenCalled();

    await type(sanctionedLoadKw, '7.5');
    await click(button(en.sizing.submit));
    await settled();
    expect(actions.recordSizing.mock.calls[0]?.[0]).toMatchObject({
      sizing: { inputs: { monthlyUnitsKwh: 1200, roofAreaSqm: 80, sanctionedLoadKw: 7.5 } },
    });
  });

  it('stays in the boxes of a score rule', async () => {
    const rule: ScoreRuleDto = {
      id: newId(),
      entityId: 1,
      segment: null,
      factor: 'system_size',
      match: { unit: 'kw', min: 5 },
      points: 10,
    };
    actions.setScoreRules.mockResolvedValue({ ok: false, error: 'internal' });
    await show(
      <ScoreForm
        scope={{ entityId: 1, segment: null }}
        whose="Shakti Supreme"
        initial={[rule]}
        sources={[]}
        back={'/'}
      />,
    );
    const words = en.pipelineSettings;
    await type(words.sizeFrom, '7,5');
    await type(words.rulePoints, '1,2');
    await click(button(words.saveRules));
    expect(box(words.sizeFrom).value).toBe('7,5');
    expect(saidOf(words.sizeFrom)).toEqual([POINT]);
    expect(saidOf(words.rulePoints)).toEqual([WHOLE]);
    expect(actions.setScoreRules).not.toHaveBeenCalled();
    await type(words.sizeFrom, 'five');
    await type(words.rulePoints, '₹5');
    await click(button(words.saveRules));
    expect(saidOf(words.sizeFrom)).toEqual([A_NUMBER]);
    expect(saidOf(words.rulePoints)).toEqual([WHOLE]);
    expect(actions.setScoreRules).not.toHaveBeenCalled();

    await type(words.sizeFrom, '1,200');
    await type(words.rulePoints, '-5');
    await click(button(words.saveRules));
    await settled();
    expect(actions.setScoreRules.mock.calls[0]?.[0]).toMatchObject({
      rules: [{ match: { min: 1200 }, points: -5 }],
    });
  });

  it('stays in the box of the most leads one converter takes', async () => {
    const person = {
      userId: newId(),
      name: 'Asha',
      teamId: null,
      roleKey: 'lead_converter',
      isConverter: true,
      presence: 'present' as const,
      maxOpen: 40,
      languages: [],
      segments: [],
    };
    actions.saveCallerProfile.mockResolvedValue({ ok: false, error: 'internal' });
    await show(
      <ConvertersScreen
        initial={[person]}
        held={{}}
        entityId={1}
        companies={{ 1: 'Shakti Supreme' }}
        inTeam
      />,
    );
    await click(button(en.converters.edit));
    await type(en.converters.dialog.maxOpen, '7,5');
    await click(button(en.converters.dialog.submit));
    expect(box(en.converters.dialog.maxOpen).value).toBe('7,5');
    expect(saidOf(en.converters.dialog.maxOpen)).toEqual([WHOLE]);
    expect(actions.saveCallerProfile).not.toHaveBeenCalled();
    // Nothing is said of it as it is put right.
    await type(en.converters.dialog.maxOpen, '7');
    expect(saidOf(en.converters.dialog.maxOpen)).toEqual([]);
    // Save never does nothing without a word.
    for (const typed of ['₹1,200', '1, 200', '1,200 leads', '1 200', 'abc', '0x10', '40.5']) {
      await type(en.converters.dialog.maxOpen, typed);
      await click(button(en.converters.dialog.submit));
      expect(saidOf(en.converters.dialog.maxOpen), typed).toEqual([WHOLE]);
    }
    expect(actions.saveCallerProfile).not.toHaveBeenCalled();

    await type(en.converters.dialog.maxOpen, '1,000');
    await click(button(en.converters.dialog.submit));
    await settled();
    expect(actions.saveCallerProfile.mock.calls[0]?.[0]).toMatchObject({ maxOpen: 1000 });
  });
});
