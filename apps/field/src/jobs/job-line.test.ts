import { t } from '../i18n';
import {
  checklistRecord,
  materialRecord,
  projectRecord,
  slotRecord,
  stepRecord,
} from '../test/fake-office';
import { lineOf, workOfJob } from './job-line';
import { NO_RECORDS, type JobRecords } from './job-records';

// A job's line of steps: which one is the present one, what is said of each, and what of the work
// stands under it, so that nothing to be done is ever only under More.

const JOB = 'job';
const NOW = new Date('2026-11-28T06:00:00.000Z');
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString();
const project = { ...projectRecord('site'), id: JOB } as unknown as JobRecords['projects'][number];
const step = (key: string, position: number, extra: object = {}) =>
  ({ ...stepRecord(JOB, position, key), id: key, ...extra }) as JobRecords['milestones'][number];
const done = { state: 'done', doneAt: '2026-11-20T04:30:00.000Z' };
const visit = (stepId: string | null, hours: number, extra: Record<string, unknown> = {}) =>
  ({
    ...slotRecord(JOB, stepId, at(hours), extra),
    id: `${String(stepId)} ${String(hours)}`,
  }) as unknown as JobRecords['slots'][number];
const delivery = (state: string) =>
  ({ ...materialRecord(JOB), state, id: state }) as unknown as JobRecords['material'][number];
const records = (of: Partial<JobRecords>): JobRecords => ({
  ...NO_RECORDS,
  read: true,
  projects: [project],
  ...of,
});
const line = (of: Partial<JobRecords>) =>
  lineOf(records(of), project, NOW).map((s) => [s.title, s.state, s.work.map((w) => w.kind)]);

describe('the line of a job', () => {
  it('has the first open step as the present one, with its work under it', () => {
    const milestones = [
      step('survey', 1, done),
      step('dispatch', 2, { state: 'skipped' }),
      step('install', 3),
      step('handover', 4),
    ];
    const list = { ...checklistRecord('list', 'install'), id: 'list' };
    const checklists = [list] as unknown as JobRecords['checklists'];
    expect(line({ milestones, checklists })).toEqual([
      ['Survey', 'done', []],
      ['Dispatch', 'done', []],
      ['Installation', 'open', ['checklist']],
      ['Handover', 'later', []],
    ]);
    expect(lineOf(records({ milestones, checklists }), project, NOW).map((s) => s.note)).toEqual([
      t('jobs.stepDoneOn', { day: '20-\u206011-\u20602026' }),
      t('jobs.stepSkipped'),
      undefined,
      undefined,
    ]);
    // What stands under no step yet is under More.
    expect(workOfJob(records({ milestones, checklists }), project).map((w) => w.kind)).toEqual([
      'survey',
      'checklist',
    ]);
  });

  it('offers the signature once the job is at its handover, or the office booked it before', () => {
    const list = (of: Partial<JobRecords>) =>
      workOfJob(records(of), project).some((w) => w.kind === 'signature');
    const early = [step('install', 1), step('handover', 2)];
    expect(list({ milestones: early })).toBe(false);
    expect(list({ milestones: early, slots: [visit('install', 24)] })).toBe(false);
    // A visit for the handover, booked by the office, asks for it.
    expect(list({ milestones: early, slots: [visit('handover', 24)] })).toBe(true);
    // From the last step on, and after it.
    expect(list({ milestones: [step('install', 1, done), step('handover', 2)] })).toBe(true);
    expect(list({ milestones: [step('install', 1, done), step('handover', 2, done)] })).toBe(true);
    // The step before it is marked done on the phone, and not sent yet.
    const waiting = [
      {
        name: 'projects.milestone.complete',
        recordId: JOB,
        input: { projectId: JOB, milestoneKey: 'install' },
        photos: [],
      },
    ];
    expect(list({ milestones: early, waiting })).toBe(true);
    // One that is taken is there to be read, whatever the office moved since.
    const signed = [{ projectId: JOB, state: 'sent' }] as unknown as JobRecords['signatures'];
    expect(list({ milestones: early, signatures: signed })).toBe(true);
    expect(list({ milestones: [step('install', 1)] })).toBe(false);
  });

  it('shows a delivery on its way wherever the job stands, and an arrived one no more', () => {
    const milestones = [step('install', 1), step('handover', 2)];
    expect(line({ milestones, material: [delivery('in_transit')] })).toEqual([
      ['Installation', 'open', ['delivery']],
      ['Handover', 'later', []],
    ]);
    expect(line({ milestones, material: [delivery('delivered')] })[0]?.[2]).toEqual([]);
  });

  it('is the visits of a job that has no steps', () => {
    const slots = [
      visit(null, 24, { subsidyStage: 'installation' }),
      visit(null, -48, { subsidyStage: 'survey', state: 'done' }),
      visit(null, 72, { subsidyStage: null }),
    ];
    expect(line({ slots })).toEqual([
      [t('jobs.stageNames.survey'), 'done', []],
      [t('jobs.stageNames.installation'), 'open', []],
      [t('jobs.aVisit'), 'later', []],
    ]);
    expect(line({})).toEqual([]);
  });
});
