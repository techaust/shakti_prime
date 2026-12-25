import {
  SavePipelineInput,
  ScoreRuleInput,
  SetDispositionsInput,
  SetScoreRulesInput,
  type PipelineSettingsViewDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  dispositionsInput,
  districtList,
  emptyRule,
  moveItem,
  nextFreeKey,
  outcomeDrafts,
  outcomeProblems,
  pipelineForm,
  pipelineFormChanges,
  pipelineLabels,
  pipelineProblems,
  rowsChanged,
  ruleDraft,
  ruleInput,
  savedPipelineForm,
  savePipelineInput,
  scoreRulesInput,
  stageStays,
  typedOntoPipeline,
  wholeOrEmpty,
  withCodes,
  withoutStage,
  withStageBack,
  type PipelineForm,
  type RuleDraft,
} from './pipeline-settings';

const ID = '01990000-0000-7000-8000-00000000c301';

describe('moveItem', () => {
  it('moves an item one place and leaves the ends alone', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c']);
    expect(moveItem([], 0, 1)).toEqual([]);
  });
});

describe('rowsChanged', () => {
  const rows = [
    { rowId: 'a', points: '5' },
    { rowId: 'b', points: '10' },
    { rowId: 'c', points: '15' },
  ];
  it('counts none as read, or once a change is put back by hand', () => {
    expect(rowsChanged(rows, rows)).toBe(0);
    expect(rowsChanged([], [])).toBe(0);
    expect(
      rowsChanged(
        rows,
        rows.map((r) => ({ ...r })),
      ),
    ).toBe(0);
  });
  it('counts each changed, added and removed row, and a new order once', () => {
    const changed = rows.map((r) => (r.rowId === 'b' ? { ...r, points: '11' } : r));
    expect(rowsChanged(rows, changed)).toBe(1);
    expect(rowsChanged(rows, [...changed, { rowId: 'd', points: '' }])).toBe(2);
    expect(rowsChanged(rows, rows.slice(0, 2))).toBe(1);
    expect(rowsChanged(rows, rows.toReversed())).toBe(1);
    // A row in the middle that goes moves no other row.
    expect(
      rowsChanged(
        rows,
        rows.filter((r) => r.rowId !== 'b'),
      ),
    ).toBe(1);
  });
});

describe('wholeOrEmpty and districtList', () => {
  it('reads a whole number, an empty box as none, and anything else as not a number', () => {
    expect(wholeOrEmpty(' 48 ')).toBe(48);
    expect(wholeOrEmpty('-5')).toBe(-5);
    expect(wholeOrEmpty('')).toBeNull();
    expect(wholeOrEmpty('4.5')).toBeNaN();
    expect(wholeOrEmpty('ten')).toBeNaN();
  });

  it('splits districts on commas and lines, once each whatever the case', () => {
    expect(districtList('Nashik, Pune\nnashik,, Jalgaon ')).toEqual(['Nashik', 'Pune', 'Jalgaon']);
    expect(districtList('  ')).toEqual([]);
  });
});

describe('call outcomes', () => {
  it('finds the lowest free number key, and none when all nine are used', () => {
    expect(nextFreeKey([{ key: 1 }, { key: 3 }])).toBe(2);
    expect(nextFreeKey([])).toBe(1);
    expect(nextFreeKey(Array.from({ length: 9 }, (_, i) => ({ key: i + 1 })))).toBeUndefined();
  });

  it('makes an input the contract accepts, keeping stored codes and leaving new ones to the command', () => {
    const drafts = outcomeDrafts([
      {
        id: ID,
        entityId: null,
        segment: null,
        key: 1,
        code: 'interested',
        label: 'Interested',
        nextAction: 'callback',
      },
    ]);
    drafts.push({ rowId: 'new', key: 2, label: '  Site visit booked ', nextAction: 'qualified' });
    const input = dispositionsInput({ entityId: 2, segment: 'farmer_pumps' }, [ID], drafts);
    expect(input).toEqual({
      entityId: 2,
      segment: 'farmer_pumps',
      opened: [ID],
      dispositions: [
        { key: 1, code: 'interested', label: 'Interested', nextAction: 'callback' },
        { key: 2, label: 'Site visit booked', nextAction: 'qualified' },
      ],
    });
    expect(SetDispositionsInput.safeParse(input).success).toBe(true);
  });
});

describe('what is wrong with the call results', () => {
  const row = (rowId: string, key: number, label: string) => ({
    rowId,
    key,
    label,
    nextAction: 'callback' as const,
  });
  it('names one thing for each row: a name too short, one used twice, a key used twice', () => {
    expect(outcomeProblems([row('a', 1, 'Interested'), row('b', 2, 'Busy')]).size).toBe(0);
    expect([
      ...outcomeProblems([
        row('a', 1, 'Interested'),
        row('b', 2, ' '),
        row('c', 3, 'INTERESTED '),
        row('d', 1, 'Busy'),
      ]),
    ]).toEqual([
      ['b', 'labelShort'],
      ['c', 'labelTwice'],
      ['d', 'keyTwice'],
    ]);
  });
  it('is saved once more under the codes the first save gave', () => {
    const sent = [{ ...row('a', 1, 'Interested'), code: 'interested' }, row('b', 2, 'Busy')];
    const typed = [...sent.map((d) => ({ ...d, label: `${d.label} now` })), row('c', 3, 'New')];
    expect(
      withCodes(typed, sent, [{ code: 'interested' }, { code: 'busy' }]).map((d) => d.code),
    ).toEqual(['interested', 'busy', undefined]);
  });
});

describe('score rules', () => {
  const draft = (over: Partial<RuleDraft>): RuleDraft => ({ ...emptyRule('r'), ...over });

  it('makes a valid rule input for every factor', () => {
    const drafts = [
      draft({ factor: 'source', sourceCodes: ['walk_in'], points: '20' }),
      draft({ factor: 'segment', segments: ['commercial_epc'], points: '-10' }),
      draft({ factor: 'district', districts: 'Nashik, Pune', points: '5' }),
      draft({ factor: 'system_size', unit: 'hp', min: '5', max: '', points: '15' }),
      draft({ factor: 'age_days', min: '', max: '7', points: '8' }),
    ];
    for (const d of drafts) expect(ScoreRuleInput.safeParse(ruleInput(d)).success).toBe(true);
    expect(ruleInput(drafts[3] ?? draft({}))).toEqual({
      factor: 'system_size',
      match: { unit: 'hp', min: 5 },
      points: 15,
    });
    expect(ruleInput(drafts[4] ?? draft({}))).toEqual({
      factor: 'age_days',
      match: { maxDays: 7 },
      points: 8,
    });
  });

  it('leaves wrong values for the contract to refuse rather than guessing', () => {
    for (const d of [
      draft({ points: 'ten', sourceCodes: ['walk_in'] }),
      draft({ points: '0', sourceCodes: ['walk_in'] }),
      draft({ factor: 'age_days', min: '', max: '' }),
      draft({ factor: 'system_size', min: 'big' }),
      draft({ factor: 'source', sourceCodes: [] }),
    ]) {
      expect(ScoreRuleInput.safeParse(ruleInput(d)).success).toBe(false);
    }
  });

  it('shows a stored rule as it was set, and sends it back unchanged', () => {
    const stored = {
      id: ID,
      entityId: 1,
      segment: null,
      factor: 'system_size' as const,
      match: { unit: 'kw', min: 3, max: 10 },
      points: -7,
    };
    const d = ruleDraft(stored);
    expect(d).toMatchObject({
      factor: 'system_size',
      unit: 'kw',
      min: '3',
      max: '10',
      points: '-7',
    });
    expect(ruleInput(d)).toEqual({ factor: 'system_size', match: stored.match, points: -7 });
    const input = scoreRulesInput({ entityId: 1, segment: null }, [ID], [d]);
    expect(SetScoreRulesInput.safeParse(input).success).toBe(true);
  });
});

const stage = (n: number, name: string, kind: 'open' | 'won' | 'lost' = 'open', key = name) => ({
  id: `01990000-0000-7000-8000-00000000d30${String(n)}`,
  pipelineId: ID,
  key: key.toLowerCase(),
  name,
  position: n,
  kind,
  requiredFields: [],
  archived: false,
});

const VIEW: PipelineSettingsViewDto = {
  pipeline: {
    id: ID,
    entityId: null,
    key: 'farmer_pumps',
    name: 'Farmer Pumps',
    segment: 'farmer_pumps',
    lockHours: 48,
    firstContactSlaMinutes: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  stages: [
    stage(1, 'New'),
    { ...stage(2, 'Contacted'), requiredFields: ['village'] },
    stage(3, 'Site seen'),
    stage(4, 'Won', 'won'),
    stage(5, 'Lost', 'lost'),
  ],
};

describe('a pipeline changed as a whole', () => {
  const opened = pipelineForm(VIEW);
  const names = (form: PipelineForm) => form.stages.map((s) => s.name);
  const change = (patch: Partial<PipelineForm>) => ({ ...opened, ...patch });
  const added = {
    rowId: 'new-1',
    id: null,
    key: null,
    kind: 'open' as const,
    name: 'Survey',
    requiredFields: ['pin' as const],
  };

  it('opens with its open stages apart from Won and Lost, and nothing changed', () => {
    expect(names(opened)).toEqual(['New', 'Contacted', 'Site seen']);
    expect(opened.closing.map((s) => s.name)).toEqual(['Won', 'Lost']);
    expect(opened.firstContactSlaMinutes).toBe('');
    expect(pipelineFormChanges(opened, opened)).toBe(0);
    expect(pipelineFormChanges(opened, change({ name: ' Farmer Pumps ' }))).toBe(0);
  });

  it('counts each name, need, time, new and removed stage, and the order once', () => {
    expect(pipelineFormChanges(opened, change({ name: 'Pumps', lockHours: '72' }))).toBe(2);
    expect(pipelineFormChanges(opened, change({ stages: [...opened.stages, added] }))).toBe(1);
    expect(pipelineFormChanges(opened, change({ stages: moveItem(opened.stages, 2, -1) }))).toBe(1);
    expect(pipelineFormChanges(opened, withoutStage(opened, 1))).toBe(1);
    const both = opened.stages.map((s) =>
      s.name === 'Contacted' ? { ...s, name: 'Called', requiredFields: [] } : s,
    );
    expect(pipelineFormChanges(opened, change({ stages: both }))).toBe(2);
    const won = opened.closing.map((s) => (s.name === 'Won' ? { ...s, name: 'Ordered' } : s));
    expect(pipelineFormChanges(opened, change({ closing: won }))).toBe(1);
  });

  it('takes a stage out and puts it back where it stood; a new one is simply gone', () => {
    const without = withoutStage(opened, 1);
    expect(names(without)).toEqual(['New', 'Site seen']);
    expect(without.removed.map((s) => s.name)).toEqual(['Contacted']);
    const back = withStageBack(opened, without, without.removed[0]?.rowId ?? '');
    expect(names(back)).toEqual(['New', 'Contacted', 'Site seen']);
    expect(pipelineFormChanges(opened, back)).toBe(0);
    const withNew = change({ stages: [...opened.stages, added] });
    expect(withoutStage(withNew, 3)).toEqual(opened);
  });

  it('says why a stage has to stay, for what the page can know', () => {
    const [first, contacted, seen] = VIEW.stages;
    const held = { [seen?.id ?? '']: 3 };
    expect(stageStays({ id: first?.id ?? '', key: 'new' }, 2, held)).toEqual({ because: 'kept' });
    expect(stageStays({ id: contacted?.id ?? '', key: 'contacted' }, 0, held)).toEqual({
      because: 'first',
    });
    expect(stageStays({ id: seen?.id ?? '', key: 'site seen' }, 2, held)).toEqual({
      because: 'leads',
      count: 3,
    });
    expect(stageStays({ id: contacted?.id ?? '', key: 'contacted' }, 1, held)).toBeUndefined();
    // Leads the person may not read cannot be counted, so the save says it.
    expect(stageStays({ id: seen?.id ?? '', key: 'site seen' }, 2, null)).toBeUndefined();
    expect(stageStays({ id: null, key: null }, 0, held)).toBeUndefined();
  });

  it('names what is wrong by its row or its box', () => {
    expect(pipelineProblems(opened).size).toBe(0);
    const wrong = change({
      firstContactSlaMinutes: 'soon',
      lockHours: '721',
      stages: [...opened.stages, { ...added, name: 'won' }, { ...added, rowId: 'new-2', name: '' }],
    });
    const wonRow = opened.closing[0]?.rowId ?? '';
    expect(Object.fromEntries(pipelineProblems(wrong))).toEqual({
      [wonRow]: 'nameTwice',
      'new-2': 'nameShort',
      firstContactSlaMinutes: 'notMinutes',
      lockHours: 'notHours',
    });
  });

  it('sends the pipeline as it was opened and every stage once, the removed ones after the rest', () => {
    const form = change({ ...withoutStage(opened, 1), lockHours: ' 72 ' });
    form.stages = [added, ...form.stages];
    const { input, rows } = savePipelineInput(VIEW, form);
    expect(SavePipelineInput.safeParse(input).success).toBe(true);
    expect(input).toMatchObject({ lockHours: 72, firstContactSlaMinutes: null });
    expect(input.opened.stages.map((s) => s.name)).toEqual(VIEW.stages.map((s) => s.name));
    expect(input.stages.map((s) => (s.removed ? 'removed' : s.name))).toEqual([
      'Survey',
      'New',
      'Site seen',
      'removed',
      'Won',
      'Lost',
    ]);
    expect(rows).toHaveLength(input.stages.length);
    expect(rows[0]).toBe('new-1');
  });

  it('keeps what was typed while it was saved, on top of the ids the new stages were given', () => {
    const sent = change({ stages: [...opened.stages, added] });
    const survey = { ...stage(6, 'Survey', 'open', 'custom_1'), requiredFields: ['pin' as const] };
    const answer = {
      ...VIEW,
      stages: [...VIEW.stages.slice(0, 3), survey, ...VIEW.stages.slice(3)],
    };
    const stored = savedPipelineForm(sent, answer);
    expect(stored.stages.at(-1)).toMatchObject({ rowId: 'new-1', id: survey.id });
    const typed = {
      ...sent,
      stages: sent.stages.map((s) => (s.rowId === 'new-1' ? { ...s, name: 'Site survey' } : s)),
    };
    const next = typedOntoPipeline(typed, stored);
    expect(next.stages.at(-1)).toMatchObject({ id: survey.id, name: 'Site survey' });
    expect(pipelineFormChanges(stored, next)).toBe(1);
  });
});

describe('pipelineLabels', () => {
  const line = (segment: string) => segment;
  const own = (name: string, id: number) => `${name}, ${String(id)}`;
  const pipeline = (
    entityId: number | null,
    segment: 'farmer_pumps' | 'residential_rooftop',
    name: string,
  ) => ({ ...VIEW.pipeline, entityId, segment, name });

  it('gives the shared ones by their business line first, then a company’s own with its name', () => {
    expect(
      pipelineLabels(
        [
          pipeline(4, 'farmer_pumps', 'A'),
          pipeline(null, 'residential_rooftop', 'B'),
          pipeline(null, 'farmer_pumps', 'C'),
        ],
        line,
        own,
      ).map((p) => p.label),
    ).toEqual(['farmer_pumps', 'residential_rooftop', 'farmer_pumps, 4']);
  });

  it('tells two of one line apart by their own names', () => {
    expect(
      pipelineLabels(
        [pipeline(null, 'farmer_pumps', 'Pumps'), pipeline(null, 'farmer_pumps', 'Boreholes')],
        line,
        own,
      ).map((p) => p.label),
    ).toEqual(['Boreholes', 'Pumps']);
  });
});
