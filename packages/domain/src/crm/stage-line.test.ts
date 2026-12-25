import type { OpportunityState } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { stageLine, type LineStage, type StageStep } from './stage-line';

const day = (n: number) => new Date(Date.UTC(2030, 2, n, 6));
const stage = (id: string, position: number, over: Partial<LineStage> = {}): LineStage => ({
  id,
  key: id,
  name: id.toUpperCase(),
  kind: 'open',
  position,
  archived: false,
  ...over,
});
const STAGES = [
  stage('new', 1),
  stage('contacted', 2),
  stage('qualified', 3),
  stage('quoted', 4),
  stage('won', 5, { kind: 'won' }),
  stage('lost', 6, { kind: 'lost' }),
];

const move = (fromStageId: string, stageId: string, n: number): StageStep => ({
  type: 'stage_moved',
  at: day(n),
  fromStageId,
  stageId,
});
const step = (type: 'reopened' | 'won' | 'lost', stageId: string, n: number): StageStep => ({
  type,
  at: day(n),
  fromStageId: null,
  stageId,
});

const line = (
  stageId: string,
  steps: StageStep[],
  state: OpportunityState = 'open',
  stages = STAGES,
) =>
  stageLine({ state, stageId, createdAt: day(1) }, stages, steps).map((s) => [
    s.id,
    s.current ? 'here' : s.reached ? 'passed' : 'ahead',
    s.reachedAt === null ? null : new Date(s.reachedAt).getUTCDate(),
  ]);

describe('stageLine', () => {
  it('starts a new lead at its first stage on the day of the enquiry', () => {
    expect(line('new', [])).toEqual([
      ['new', 'here', 1],
      ['contacted', 'ahead', null],
      ['qualified', 'ahead', null],
      ['quoted', 'ahead', null],
    ]);
  });

  it('gives each stage its day, and none to one that was jumped over', () => {
    expect(line('quoted', [move('new', 'qualified', 3), move('qualified', 'quoted', 8)])).toEqual([
      ['new', 'passed', 1],
      ['contacted', 'passed', null],
      ['qualified', 'passed', 3],
      ['quoted', 'here', 8],
    ]);
  });

  it('forgets the days of the stages a move back leaves ahead', () => {
    const steps = [
      move('new', 'contacted', 2),
      move('contacted', 'qualified', 3),
      move('qualified', 'contacted', 5),
    ];
    expect(line('contacted', steps)).toEqual([
      ['new', 'passed', 1],
      ['contacted', 'here', 5],
      ['qualified', 'ahead', null],
      ['quoted', 'ahead', null],
    ]);
    // Forward again past Qualified: its day of the way before is not shown between the new ones.
    expect(line('quoted', [...steps, move('contacted', 'quoted', 9)])).toEqual([
      ['new', 'passed', 1],
      ['contacted', 'passed', 5],
      ['qualified', 'passed', null],
      ['quoted', 'here', 9],
    ]);
  });

  it('ends a won lead at Won, and never shows Lost beside it', () => {
    expect(
      line('won', [move('new', 'quoted', 4), step('won', 'won', 6)], 'won').map(([id]) => id),
    ).toEqual(['new', 'contacted', 'qualified', 'quoted', 'won']);
  });

  it('shows how far a lost lead came, and the day it was closed', () => {
    expect(line('lost', [move('new', 'contacted', 2), step('lost', 'lost', 7)], 'lost')).toEqual([
      ['new', 'passed', 1],
      ['contacted', 'passed', 2],
      ['qualified', 'ahead', null],
      ['quoted', 'ahead', null],
      ['lost', 'here', 7],
    ]);
    expect(line('lost', [step('lost', 'lost', 7)], 'lost')[0]).toEqual(['new', 'passed', 1]);
  });

  it('starts again at the first stage when the lead is opened again', () => {
    const steps = [
      move('new', 'qualified', 2),
      step('lost', 'lost', 7),
      step('reopened', 'new', 10),
    ];
    expect(line('new', steps)).toEqual([
      ['new', 'here', 10],
      ['contacted', 'ahead', null],
      ['qualified', 'ahead', null],
      ['quoted', 'ahead', null],
    ]);
    expect(line('contacted', [...steps, move('new', 'contacted', 11)]).slice(0, 2)).toEqual([
      ['new', 'passed', 10],
      ['contacted', 'here', 11],
    ]);
  });

  it('leaves out an archived stage, unless the lead stands at it', () => {
    const stages = STAGES.map((s) => (s.id === 'contacted' ? { ...s, archived: true } : s));
    expect(line('qualified', [], 'open', stages).map(([id]) => id)).toEqual([
      'new',
      'qualified',
      'quoted',
    ]);
    expect(line('contacted', [], 'open', stages).map(([id]) => id)).toContain('contacted');
  });

  it('takes where the lead stands from the lead, whatever its history left out', () => {
    // A move nobody recorded, and a stage that is no longer in the pipeline.
    expect(line('qualified', [move('new', 'gone', 2)])).toEqual([
      ['new', 'passed', 1],
      ['contacted', 'passed', null],
      ['qualified', 'here', null],
      ['quoted', 'ahead', null],
    ]);
  });
});
