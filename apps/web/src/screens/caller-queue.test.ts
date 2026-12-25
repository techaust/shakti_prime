import { describe, expect, it } from 'vitest';
import { queueChange } from './caller-queue';
import { moveItem, type PipelineForm, type StageDraft } from './pipeline-settings';

const stage = (id: string, name: string, key: string | null = null): StageDraft => ({
  rowId: id,
  id,
  key,
  kind: 'open',
  name,
  requiredFields: [],
});
const SAVED: PipelineForm = {
  name: 'Pumps',
  firstContactSlaMinutes: '',
  lockHours: '48',
  stages: [
    stage('n', 'New', 'new'),
    stage('c', 'Contacted'),
    stage('q', 'Ready', 'qualified'),
    stage('s', 'Site seen'),
    stage('u', 'Quoted', 'quoted'),
  ],
  removed: [],
  closing: [],
};
const LEADS = { n: 4, c: 3, q: 9, s: 2 };
/** The form with the stage at `index` moved `by` places, one press at a time. */
const moved = (index: number, by: number, form = SAVED): PipelineForm => {
  const step = by < 0 ? -1 : 1;
  let { stages } = form;
  for (let at = index; at !== index + by; at += step) stages = moveItem(stages, at, step);
  return { ...form, stages };
};

describe('what a pipeline’s form does to the callers’ queue', () => {
  it('Qualified moved to the top: every lead before it leaves, and no new one comes in', () => {
    expect(queueChange(SAVED, moved(2, -2), LEADS)).toEqual({
      leaves: { stages: ['New', 'Contacted'], leads: 7 },
      joins: undefined,
      newLeads: 'lost',
    });
  });

  it('Qualified moved up one: the leads of the stage it passes leave, new ones still come', () => {
    expect(queueChange(SAVED, moved(2, -1), LEADS)).toEqual({
      leaves: { stages: ['Contacted'], leads: 3 },
      joins: undefined,
      newLeads: undefined,
    });
  });

  it('a stage moved past Qualified counts as Qualified moved does, both ways', () => {
    expect(queueChange(SAVED, moved(1, 1), LEADS)?.leaves?.stages).toEqual(['Contacted']);
    expect(queueChange(SAVED, moved(3, -1), LEADS)).toEqual({
      leaves: undefined,
      joins: { stages: ['Site seen'], leads: 2 },
      newLeads: undefined,
    });
  });

  it('back from the top: new leads come in again', () => {
    expect(queueChange(moved(2, -2), SAVED, LEADS)).toMatchObject({
      joins: { stages: ['New', 'Contacted'], leads: 7 },
      newLeads: 'back',
    });
  });

  it('says no number where the leads cannot be read', () => {
    expect(queueChange(SAVED, moved(2, -1), null)?.leaves).toEqual({
      stages: ['Contacted'],
      leads: null,
    });
  });

  it('is nothing for a name, a new stage, one removed, and a move on one side', () => {
    const renamed = { ...SAVED, stages: SAVED.stages.map((s) => ({ ...s, name: `${s.name} 2` })) };
    const longer = {
      ...SAVED,
      stages: [stage('x', 'Called twice'), ...SAVED.stages].map((s) =>
        s.rowId === 'x' ? { ...s, id: null } : s,
      ),
    };
    const shorter = { ...SAVED, stages: SAVED.stages.filter((s) => s.rowId !== 'c') };
    for (const form of [SAVED, renamed, longer, shorter, moved(0, 1), moved(3, 1)]) {
      expect(queueChange(SAVED, form, LEADS)).toBeUndefined();
    }
  });
});
