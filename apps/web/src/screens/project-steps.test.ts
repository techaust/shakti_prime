import { ChecklistItemsSchema, type ChecklistsDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  itemDrafts,
  itemProblems,
  itemsOf,
  keysOnto,
  kindCounts,
  stepAsks,
  withKeys,
  type ItemDraft,
} from './project-steps';

const item = (over: Partial<ItemDraft>): ItemDraft => ({
  rowId: 'r',
  key: undefined,
  name: 'Pump depth',
  kind: 'number',
  min: '',
  max: '',
  ...over,
});

describe('what a step asks for', () => {
  const checklists = {
    segments: [
      {
        segment: 'farmer_pumps',
        steps: [{ key: 'survey', title: null, versions: 1, current: { items: [1, 2, 3] } }],
      },
    ],
  } as unknown as ChecklistsDto;
  const papers = [
    { flow: 'standard' as const, stepKey: 'survey', active: true },
    { flow: 'standard' as const, stepKey: 'survey', active: false },
    { flow: 'surya_ghar' as const, stepKey: 'survey', active: true },
  ];
  const asks = stepAsks(checklists, papers);

  it('counts its items, and the papers in use for a standard installation', () => {
    expect(asks('farmer_pumps', 'survey')).toEqual({ checks: 3, papers: 1 });
    expect(asks('farmer_pumps', 'handover')).toEqual({ checks: 0, papers: 0 });
    expect(asks('residential_rooftop', 'survey')).toEqual({ checks: 0, papers: 1 });
  });
  it('says nothing of the papers of a step of the client’s own', () => {
    expect(asks('farmer_pumps', 'load_sanction')).toEqual({ checks: 0, papers: undefined });
  });
});

describe('keys', () => {
  it('stay with a step that has one, and a new one gets a free one from its name', () => {
    expect(
      withKeys([
        { key: 'survey', name: 'Site survey' },
        { key: undefined, name: 'Survey' },
        { key: undefined, name: 'Survey' },
      ]).map((r) => r.key),
    ).toEqual(['survey', 'survey_2', 'survey_3']);
  });
  it('are the old ones for a step taken out and typed again, and for a standard one', () => {
    const known = [
      { key: 'commission', name: 'Commissioning' },
      { key: 'custom_a', name: 'Site cleaned' },
      { key: 'install', name: 'Installation' },
      { key: 'dispatch', name: 'Material dispatched' },
    ];
    const typed = ['commissioning ', 'Site cleaned', 'INSTALLATION', 'Commissioning', 'New one'];
    expect(
      withKeys(
        typed.map((name) => ({ key: undefined as string | undefined, name })),
        known,
      ).map((r) => r.key),
    ).toEqual(['commission', 'custom_a', 'install', 'commissioning', 'new_one']);
    // A step that was renamed keeps its key, so another of its old name is a new step.
    expect(
      withKeys(
        [
          { key: 'install', name: 'Fitting' },
          { key: undefined, name: 'Installation' },
        ],
        known,
      ).map((r) => r.key),
    ).toEqual(['install', 'installation']);
  });
  it('join what was typed while the first save was on its way', () => {
    const typed = [
      { rowId: 'a', key: undefined, name: 'Earthing done' },
      { rowId: 'b', key: undefined, name: 'New' },
    ];
    expect(keysOnto(typed, [{ rowId: 'a', key: 'earthing' }]).map((r) => r.key)).toEqual([
      'earthing',
      undefined,
    ]);
  });
});

describe('the items of a checklist', () => {
  it('open as they are stored and are sent back unchanged', () => {
    const items = [
      { key: 'depth', label: 'Pump depth', kind: 'number' as const, min: 50, max: null },
      { key: 'earth', label: 'Earthing', kind: 'yes_no' as const, min: null, max: null },
    ];
    expect(itemsOf(withKeys(itemDrafts(items)))).toEqual(items);
  });
  it('need a name and a range that is numbers, the lowest not above the highest', () => {
    expect(itemProblems([item({}), item({ rowId: 'b', min: '1', max: '1,000' })]).size).toBe(0);
    expect([
      ...itemProblems([
        item({ rowId: 'a', name: ' ' }),
        item({ rowId: 'b', min: '9', max: '1' }),
        item({ rowId: 'c', min: 'low' }),
        // What another kind of answer still holds in its boxes is not sent, so not judged.
        item({ rowId: 'd', kind: 'yes_no', min: 'low' }),
      ]),
    ]).toEqual([
      ['a', 'labelMissing'],
      ['b', 'boundsWrong'],
      ['c', 'boundsWrong'],
    ]);
  });
  it('keep a range for a number alone', () => {
    const sent = itemsOf(
      withKeys([item({ min: '1', max: '1,000' }), item({ kind: 'yes_no', min: '4' })]),
    );
    expect(sent.map((i) => [i.min, i.max])).toEqual([
      [1, 1000],
      [null, null],
    ]);
    expect(ChecklistItemsSchema.safeParse(sent).success).toBe(true);
  });
  it('are counted by kind, in the order the kinds are offered', () => {
    const items = [
      { kind: 'number' as const },
      { kind: 'yes_no' as const },
      { kind: 'number' as const },
    ];
    expect(kindCounts(items, ['yes_no', 'number', 'text', 'photo_required'])).toEqual([
      { kind: 'yes_no', count: 1 },
      { kind: 'number', count: 2 },
    ]);
  });
});
