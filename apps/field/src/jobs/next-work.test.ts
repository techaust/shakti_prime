import {
  ENTITY,
  checklistRecord,
  materialRecord,
  projectRecord,
  slotRecord,
  stepRecord,
} from '../test/fake-office';
import { NO_RECORDS, type JobRecords, type Waiting } from './job-records';
import { nextWork } from './next-work';

const JOB = 'job';
const NOW = new Date('2026-11-28T06:00:00.000Z');
const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR).toISOString();

const step = (key: string, position: number, state: 'open' | 'done' | 'skipped' = 'open') =>
  ({
    ...stepRecord(JOB, position, key),
    state,
    id: key,
  }) as unknown as JobRecords['milestones'][number];
const visit = (stepId: string | null, hours: number, extra: Record<string, unknown> = {}) =>
  ({
    ...slotRecord(JOB, stepId, at(hours), extra),
    id: `visit ${String(stepId)}`,
  }) as unknown as JobRecords['slots'][number];
const checklist = (key: string) =>
  ({
    ...checklistRecord(`list ${key}`, key),
    id: `list ${key}`,
  }) as unknown as JobRecords['checklists'][number];
const check = (stepId: string, state: 'submitted' | 'signed_off' | 'rejected', hours = -1) =>
  ({
    id: `check ${stepId} ${String(hours)}`,
    entityId: ENTITY,
    projectId: JOB,
    milestoneId: stepId,
    checklistId: `list ${stepId}`,
    state,
    answers: [],
    submittedAt: at(hours),
    submittedBy: 'person',
    decidedAt: null,
    rejectReason: state === 'rejected' ? 'The earth pit cover is missing.' : null,
  }) as unknown as JobRecords['inspections'][number];
const delivery = (state: 'in_transit' | 'delivered', dispatchNo = 7) =>
  ({
    ...materialRecord(JOB),
    state,
    dispatchNo,
    id: `delivery ${String(dispatchNo)}`,
  }) as unknown as JobRecords['material'][number];
const waiting = (name: string, recordId: string, input: Record<string, unknown> = {}): Waiting => ({
  name,
  recordId,
  input: { projectId: JOB, ...input },
  photos: [],
});
const survey = (state: 'open' | 'submitted') =>
  ({
    id: 'survey',
    projectId: JOB,
    kind: 'pump',
    state,
    answers: {},
    answeredAt: {},
  }) as unknown as JobRecords['surveys'][number];

function job(records: Partial<JobRecords>, project: Record<string, unknown> = {}): JobRecords {
  return {
    ...NO_RECORDS,
    read: true,
    projects: [
      { ...projectRecord('site'), id: JOB, ...project },
    ] as unknown as JobRecords['projects'],
    ...records,
  };
}

/** The answer in a few words, so that a row of the table reads as its case. */
function answer(records: JobRecords, now = NOW): string {
  const next = nextWork(records, JOB, now);
  if (next === undefined) return 'nothing known';
  switch (next.kind) {
    case 'closed':
      return `closed: ${next.state}, ${String(next.reason)}`;
    case 'correct':
      return `correct ${next.step.key}: ${String(next.reason)}`;
    case 'arrival':
      return `arrival of ${String(next.delivery.dispatchNo)}`;
    case 'checklist':
      return `checklist ${next.step.key}`;
    case 'visitDone':
      return `visit done: ${next.slot.id}`;
    case 'stepDone':
      return `step done: ${next.step.key}`;
    case 'waits':
      return `waits: ${next.for.on}`;
    default:
      return next.kind;
  }
}

const INSTALL = [step('survey', 1, 'done'), step('install', 2)];

const CASES: [what: string, records: JobRecords, answer: string][] = [
  ['no such job on the phone', { ...NO_RECORDS, read: true }, 'nothing known'],

  // 1. A job that is not in progress has nothing to do, whatever else it holds.
  [
    'on hold, with a checklist sent back and material on its way',
    job(
      {
        milestones: INSTALL,
        checklists: [checklist('install')],
        inspections: [check('install', 'rejected')],
        material: [delivery('in_transit')],
      },
      { state: 'on_hold', holdReason: 'The customer is away.' },
    ),
    'closed: on_hold, The customer is away.',
  ],
  ['finished', job({ milestones: INSTALL }, { state: 'completed' }), 'closed: completed, null'],
  [
    'cancelled',
    job({ milestones: INSTALL }, { state: 'cancelled', cancelReason: 'No water.' }),
    'closed: cancelled, No water.',
  ],

  // 2. What came back is first.
  [
    'a checklist sent back, with material on its way and a visit started',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'rejected')],
      material: [delivery('in_transit')],
      slots: [visit('install', -1)],
    }),
    'correct install: The earth pit cover is missing.',
  ],
  [
    'a checklist sent back and corrected, on its way to the office',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'rejected')],
      waiting: [waiting('projects.qc.submit', 'install')],
    }),
    'waits: decision',
  ],
  [
    'a checklist sent back, corrected and signed off',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'rejected', -5), check('install', 'signed_off', -1)],
    }),
    'step done: install',
  ],
  [
    'a checklist sent back whose step the office has closed since',
    job({
      milestones: [step('install', 1, 'done'), step('earthing', 2)],
      checklists: [checklist('install'), checklist('earthing')],
      inspections: [check('install', 'rejected')],
    }),
    'checklist earthing',
  ],

  // 3. Material on its way.
  [
    'two deliveries on their way: the first sent is first',
    job({ milestones: INSTALL, material: [delivery('in_transit', 9), delivery('in_transit', 7)] }),
    'arrival of 7',
  ],
  [
    'an arrival recorded and waiting to be sent',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      material: [delivery('in_transit')],
      waiting: [waiting('inventory.dispatch.arrive', 'delivery 7')],
    }),
    'checklist install',
  ],

  // 4. The open step's own work.
  ['the survey not begun', job({ milestones: [step('survey', 1), step('install', 2)] }), 'survey'],
  [
    'the survey half filled in',
    job({ milestones: [step('survey', 1)], surveys: [survey('open')] }),
    'survey',
  ],
  [
    'the survey sent, still on the phone',
    job({
      milestones: [step('survey', 1)],
      waiting: [waiting('projects.survey.submit', 'survey')],
    }),
    'step done: survey',
  ],
  [
    "the survey at the office, its step's checklist not filled in",
    job({
      milestones: [step('survey', 1)],
      surveys: [survey('submitted')],
      checklists: [checklist('survey')],
    }),
    'checklist survey',
  ],
  [
    'an installation with its checklist',
    job({ milestones: INSTALL, checklists: [checklist('install')] }),
    'checklist install',
  ],
  [
    'a checklist whose items the office took away',
    job({
      milestones: INSTALL,
      checklists: [{ ...checklist('install'), items: [] }],
    }),
    'step done: install',
  ],
  ['a handover not signed', job({ milestones: [step('handover', 1)] }), 'signature'],
  [
    'a handover signed on this phone',
    job({
      milestones: [step('handover', 1)],
      signatures: [
        {
          projectId: JOB,
          signerName: 'Bhanwar Lal',
          recordedAt: at(-1),
          photoId: 'p',
          state: 'sent',
        },
      ],
    }),
    'step done: handover',
  ],
  [
    "another job's signature is not this one's",
    job({
      milestones: [step('handover', 1)],
      signatures: [
        {
          projectId: 'other',
          signerName: 'Shanti',
          recordedAt: at(-1),
          photoId: 'p',
          state: 'sent',
        },
      ],
    }),
    'signature',
  ],

  // 5. The visit, once it has started and its work is sent.
  [
    'the checklist sent during the visit',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      waiting: [waiting('projects.qc.submit', 'install')],
      slots: [visit('install', -1)],
    }),
    'visit done: visit install',
  ],
  [
    'the checklist sent before the visit starts, which the office would refuse to close',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'submitted')],
      slots: [visit('install', 1)],
    }),
    'waits: decision',
  ],
  [
    'the visit marked done and waiting to be sent',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'submitted')],
      slots: [visit('install', -1)],
      waiting: [waiting('projects.slot.done', 'visit install')],
    }),
    'waits: decision',
  ],
  [
    "today's visit is for a later step than the open one: that step's work first",
    job({
      milestones: [step('order', 1), step('install', 2)],
      checklists: [checklist('install')],
      slots: [visit('install', -1)],
    }),
    'checklist install',
  ],

  // 6. The step.
  [
    'the check signed off, its visit done',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'signed_off')],
      slots: [visit('install', -2, { state: 'done', doneAt: at(-1) })],
    }),
    'step done: install',
  ],
  [
    'the check at the office',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'submitted')],
    }),
    'waits: decision',
  ],
  [
    'a step marked done and waiting to be sent: the next one is open',
    job({
      milestones: [step('install', 1), step('handover', 2)],
      waiting: [waiting('projects.milestone.complete', JOB, { milestoneKey: 'install' })],
    }),
    'signature',
  ],
  [
    'a step with no checklist whose visit is still ahead',
    job({ milestones: INSTALL, slots: [visit('install', 20)] }),
    'waits: visit',
  ],

  // A visit of a day that has passed is not over until it is marked.
  [
    'yesterday’s visit not marked done, its step waiting for the sign-off',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      inspections: [check('install', 'submitted')],
      slots: [visit('install', -24)],
    }),
    'visit done: visit install',
  ],
  [
    'yesterday’s visit not marked done, with its own work still to do',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      slots: [visit('install', -24)],
    }),
    'checklist install',
  ],
  [
    'the visit of a step that is over not marked done, with the next step’s work open',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      slots: [visit('survey', -24)],
    }),
    'visit done: visit survey',
  ],
  [
    'the same, with a visit today: today’s work is first',
    job({
      milestones: INSTALL,
      checklists: [checklist('install')],
      slots: [visit('survey', -24), visit('install', 2)],
    }),
    'checklist install',
  ],
  [
    'two visits left open: the older one first',
    job({ slots: [visit('b', -24), visit('a', -48)] }),
    'visit done: visit a',
  ],
  [
    'yesterday’s visit not marked done, and the next one later today',
    job({ slots: [visit('b', -24), visit('a', 2)] }),
    'visit done: visit b',
  ],
  [
    'yesterday’s visit marked done on the phone, waiting to be sent',
    job({
      slots: [visit('a', -24)],
      waiting: [waiting('projects.slot.done', 'visit a')],
    }),
    'waits: office',
  ],

  // 7. What the job waits for.
  [
    "the material's step before any has left the store",
    job({ milestones: [step('dispatch', 1), step('install', 2)] }),
    'waits: material',
  ],
  [
    "the material's step once it has arrived",
    job({
      milestones: [step('dispatch', 1), step('install', 2)],
      material: [delivery('delivered')],
    }),
    'step done: dispatch',
  ],
  ['every step done', job({ milestones: [step('install', 1, 'done')] }), 'waits: office'],

  // PM Surya Ghar: visits and no steps.
  [
    'a survey visit of the scheme',
    job(
      { slots: [visit(null, 1, { subsidyStage: 'survey' })] },
      { segment: 'residential_rooftop' },
    ),
    'survey',
  ],
  [
    'the scheme’s survey sent, its visit begun',
    job({
      slots: [visit(null, -1, { subsidyStage: 'survey' })],
      surveys: [survey('submitted')],
    }),
    'visit done: visit null',
  ],
  [
    'a net meter visit of the scheme that has begun',
    job({ slots: [visit(null, -1, { subsidyStage: 'net_metering' })] }),
    'visit done: visit null',
  ],
  [
    'a net meter visit of the scheme next week',
    job({ slots: [visit(null, 7 * 24, { subsidyStage: 'net_metering' })] }),
    'waits: visit',
  ],
  [
    'the scheme’s survey visit of yesterday, never marked, its survey sent',
    job({
      slots: [visit(null, -24, { subsidyStage: 'survey' })],
      surveys: [survey('submitted')],
    }),
    'visit done: visit null',
  ],
  ['a job of the scheme with nothing booked', job({}), 'waits: office'],
];

describe('what to do next on a job', () => {
  it.each(CASES)('%s', (_what, records, expected) => {
    expect(answer(records)).toBe(expected);
  });

  it('offers a visit done from the minute it starts, as the office takes it', () => {
    const records = job({ slots: [visit(null, 0, { subsidyStage: 'net_metering' })] });
    expect(answer(records, new Date(NOW.getTime() - 1))).toBe('waits: visit');
    expect(answer(records)).toBe('visit done: visit null');
  });
});
