import logger from '@nozbe/watermelondb/utils/common/logger';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import { fakeCapture } from '../test/fake-capture';
import {
  checklistRecord,
  companyRecord,
  ENTITY,
  fakeOffice,
  materialRecord,
  officeId,
  PERSON,
  projectRecord,
  siteRecord,
  slotRecord,
  stepRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import { ChecklistScreen } from './checklist-screen';
import { JobScreen } from './job-screen';
import { MaterialScreen } from './material-screen';
import { SignatureScreen } from './signature-screen';
import { SurveyScreen } from './survey-screen';

// The pages of a job as they stand: what the job offers and never offers, what a screen reader is
// told of each thing that can be pressed, and that nothing private is on them, at every text size.

logger.silence();
let mockScale = 1;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => ({ width: 360, height: 800, scale: 2, fontScale: mockScale }),
}));

const HOUR = 60 * 60_000;
let n = 0;

type Step = 'survey' | 'dispatch' | 'install' | 'handover';
interface Given {
  /** The steps in their order; those before `at` are done. */
  steps?: Step[];
  at?: Step;
  project?: Record<string, unknown>;
  /** Hours from now to a visit for the present step, or none. */
  visit?: number;
  checklist?: boolean;
  /** The step's check at the office. */
  check?: 'submitted' | 'signed_off' | 'rejected';
  delivery?: 'in_transit' | 'delivered';
}

function putJob(
  office: FakeOffice,
  { steps = ['install', 'handover'], at = 'install', project, visit, ...given }: Given,
): string {
  const [siteId, projectId, checklistId] = [officeId(), officeId(), officeId()];
  office.put('reference', '00000000-0000-7000-8000-000000000002', companyRecord());
  office.put('customer_sites', siteId, siteRecord(officeId()));
  office.put('projects', projectId, { ...projectRecord(siteId), ...project });
  let present = '';
  for (const [i, key] of steps.entries()) {
    const id = officeId();
    if (key === at) present = id;
    office.put('project_milestones', id, {
      ...stepRecord(projectId, i + 1, key),
      ...(i < steps.indexOf(at) ? { state: 'done', doneAt: '2026-11-20T04:30:00.000Z' } : {}),
    });
  }
  if (visit !== undefined) {
    const startsAt = new Date(office.now() + visit * HOUR).toISOString();
    office.put('schedule_slots', officeId(), slotRecord(projectId, present, startsAt));
  }
  if (given.checklist === true) {
    office.put('checklists', officeId(), checklistRecord(checklistId, at));
  }
  if (given.check !== undefined) {
    office.put('qc_inspections', officeId(), {
      entityId: ENTITY,
      projectId,
      milestoneId: present,
      checklistId,
      state: given.check,
      answers: [
        { key: 'earthing', value: true },
        { key: 'panel_photo', value: [officeId()] },
      ],
      submittedAt: '2026-11-28T05:00:00.000Z',
      submittedBy: PERSON,
      decidedAt: null,
      rejectReason: given.check === 'rejected' ? 'The earth pit cover is missing.' : null,
    });
  }
  if (given.delivery !== undefined) {
    office.put('material_issues', officeId(), {
      ...materialRecord(projectId),
      state: given.delivery,
      ...(given.delivery === 'delivered' ? { deliveredAt: '2026-11-28T05:30:00.000Z' } : {}),
    });
  }
  return projectId;
}

async function phoneWith(given: Given) {
  const office = fakeOffice();
  const projectId = putJob(office, given);
  n += 1;
  const engine = createSyncEngine(
    memoryDatabase(`job-pages-${String(n)}`),
    office.transport(PERSON),
    { owner: PERSON, now: office.now },
  );
  await engine.syncOnce();
  return { office, engine, projectId, now: () => new Date(office.now()) };
}
type Phone = Awaited<ReturnType<typeof phoneWith>>;

const wrap = (engine: SyncEngine, page: ReactElement) => (
  <SyncEngineProvider value={engine}>{page}</SyncEngineProvider>
);
const nothing = () => undefined;
const showJob = async (
  { engine, projectId, now }: Phone,
  onOpen: (to: unknown) => void = nothing,
) => {
  await render(
    wrap(engine, <JobScreen projectId={projectId} onOpen={onOpen} onBack={nothing} now={now} />),
  );
  await screen.findByRole('header', { name: 'Bhanwar Lal' });
};

/** Everything the page can be asked for: its own buttons, then what is behind More. */
async function offered(): Promise<string[]> {
  const names = () =>
    screen.queryAllByRole('button').map((b) => String(b.props.accessibilityLabel));
  const own = names();
  const more = screen.queryByRole('button', { name: t('jobs.more') });
  if (more === null) return own;
  await fireEvent.press(more);
  return [...new Set([...own, ...names()])];
}

beforeEach(() => {
  mockScale = 1;
});

describe('what a job offers', () => {
  const VISIT = t('jobs.markVisitDone');
  const STEP = t('jobs.markDone');
  /** Each state of a job; the main button it opens on, and which of the two marks it offers. */
  const CASES: [string, Given, { main?: string; visit?: true; step?: true; says: string }][] = [
    [
      'on hold, with a visit that has begun',
      { visit: -1, project: { state: 'on_hold', holdReason: 'The loan is not cleared.' } },
      { says: 'The loan is not cleared.' },
    ],
    [
      'cancelled',
      { visit: -1, project: { state: 'cancelled', cancelReason: 'The customer went elsewhere.' } },
      { says: 'The customer went elsewhere.' },
    ],
    [
      'its visit is later today',
      { visit: 3 },
      { main: t('jobs.directions'), says: t('jobs.band.visit') },
    ],
    [
      'the checklist is still to fill, the visit not begun',
      { visit: 3, checklist: true },
      { main: t('jobs.main.checklist'), says: t('jobs.band.checklist', { step: 'Installation' }) },
    ],
    [
      'the checklist is still to fill, the visit begun',
      { visit: -1, checklist: true },
      {
        main: t('jobs.main.checklist'),
        visit: true,
        says: t('jobs.band.checklist', { step: 'Installation' }),
      },
    ],
    [
      'the checklist is with the office, which has not decided',
      { checklist: true, check: 'submitted' },
      { main: t('jobs.directions'), says: t('jobs.band.decision') },
    ],
    [
      'the checklist was sent back',
      { checklist: true, check: 'rejected' },
      { main: t('jobs.main.correctName'), says: 'The earth pit cover is missing.' },
    ],
    [
      'the checklist is signed off',
      { checklist: true, check: 'signed_off' },
      { main: STEP, step: true, says: t('jobs.band.stepChecked') },
    ],
    [
      'the checklist is signed off, the next visit ahead',
      { checklist: true, check: 'signed_off', visit: 30 },
      { main: t('jobs.directions'), says: t('jobs.band.visit') },
    ],
    [
      'nothing has left the store',
      { steps: ['dispatch', 'install'], at: 'dispatch' },
      { main: t('jobs.directions'), says: t('jobs.band.material') },
    ],
    [
      'material is on its way',
      { steps: ['dispatch', 'install'], at: 'dispatch', delivery: 'in_transit' },
      { main: t('jobs.main.arrival'), says: t('today.onTheWay') },
    ],
    [
      'the material has arrived',
      { steps: ['dispatch', 'install'], at: 'dispatch', delivery: 'delivered' },
      { main: STEP, step: true, says: t('jobs.band.stepNoCheck') },
    ],
  ];

  it.each(CASES)('%s', async (_state, given, { main, visit = false, step = false, says }) => {
    await showJob(await phoneWith(given));
    expect(screen.getAllByText(new RegExp(says.replace(/[()]/g, '.'))).length).toBeGreaterThan(0);
    const names = await offered();
    if (main !== undefined && main !== t('jobs.directions')) expect(names).toContain(main);
    if (main === t('jobs.directions')) {
      expect(names).toContain(t('today.directionsTo', { place: 'Bhanwar Lal, Kishangarh' }));
    }
    expect({ visit: names.includes(VISIT), step: names.includes(STEP) }).toEqual({ visit, step });
  });

  it('a visit of another day that was never marked, by its day', async () => {
    await showJob(await phoneWith({ visit: -48 }));
    expect(await offered()).toContain(t('jobs.markVisitOfDone', { day: '26-\u206011-\u20602026' }));
  });

  it('says that a visit of another day is not marked done, and offers it first', async () => {
    const day = '27-\u206011-\u20602026';
    await showJob(await phoneWith({ visit: -24 }));
    expect(screen.getByText(t('jobs.band.visitOfDone', { day }))).toBeTruthy();
    // The same press as a visit of today, named by its day; it asks as that one does.
    await fireEvent.press(screen.getByRole('button', { name: t('jobs.markVisitOfDone', { day }) }));
    expect(screen.getByText(t('jobs.askVisit'))).toBeTruthy();
    expect(screen.queryByText(t('jobs.band.office'))).toBeNull();
  });

  it('says it beside the work of that visit which is still to do', async () => {
    const day = '27-\u206011-\u20602026';
    await showJob(await phoneWith({ visit: -24, checklist: true }));
    expect(screen.getByRole('button', { name: t('jobs.main.checklist') })).toBeTruthy();
    expect(screen.getByText(new RegExp(`${t('jobs.band.visitPassed', { day })}$`))).toBeTruthy();
    expect(await offered()).toContain(t('jobs.markVisitOfDone', { day }));
  });

  it('that it is no longer on the list, with the way out, when the office took it away', async () => {
    const phone = await phoneWith({});
    phone.office.remove(phone.projectId);
    await act(() => phone.engine.syncOnce().then(nothing));
    const back = jest.fn();
    await render(
      wrap(
        phone.engine,
        <JobScreen projectId={phone.projectId} onOpen={nothing} onBack={back} now={phone.now} />,
      ),
    );
    expect(await screen.findByText(t('jobs.missing'))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('jobs.toToday') }));
    expect(back).toHaveBeenCalledTimes(1);
  });
});

/** Each page of a job, once its records are read, and the one main button it has. */
const PAGES: Record<
  string,
  { given: Given; page: (phone: Phone) => ReactElement; main: string | undefined }
> = {
  job: {
    given: { visit: -1, checklist: true, delivery: 'delivered' },
    page: ({ projectId, now }) => (
      <JobScreen projectId={projectId} onOpen={nothing} onBack={nothing} now={now} />
    ),
    main: t('jobs.main.checklist'),
  },
  survey: {
    given: { steps: ['survey', 'install'], at: 'survey' },
    page: ({ projectId }) => (
      <SurveyScreen projectId={projectId} onBack={nothing} capture={fakeCapture()} />
    ),
    main: t('survey.submit'),
  },
  checklist: {
    given: { checklist: true, check: 'rejected' },
    page: ({ projectId }) => (
      <ChecklistScreen
        projectId={projectId}
        stepKey="install"
        onBack={nothing}
        capture={fakeCapture()}
      />
    ),
    main: t('checklist.again'),
  },
  'a checklist that was sent': {
    given: { checklist: true, check: 'submitted' },
    page: ({ projectId }) => (
      <ChecklistScreen
        projectId={projectId}
        stepKey="install"
        onBack={nothing}
        capture={fakeCapture()}
      />
    ),
    main: undefined,
  },
  material: {
    given: { delivery: 'in_transit' },
    page: ({ projectId }) => (
      <MaterialScreen projectId={projectId} onBack={nothing} capture={fakeCapture()} />
    ),
    main: t('material.photographNamed', { number: 7 }),
  },
  signature: {
    given: { at: 'handover' },
    page: ({ projectId }) => (
      <SignatureScreen projectId={projectId} onBack={nothing} capture={fakeCapture()} />
    ),
    main: t('signature.accept'),
  },
};

interface Part {
  type: string;
  props: Record<string, unknown>;
  children: (Part | string)[] | null;
}
/** The parts of a page in the order they are read. */
function partsOf(node: unknown): Part[] {
  if (Array.isArray(node)) return node.flatMap(partsOf);
  if (node === null || typeof node !== 'object') return [];
  const part = node as Part;
  return [part, ...(part.children ?? []).flatMap(partsOf)];
}
const textOf = (part: Part | string): string =>
  typeof part === 'string' ? part : (part.children ?? []).map(textOf).join('');

const PRESSED = new Set(['button', 'radio', 'checkbox', 'tab']);

describe('the pages of a job, at every size of the phone’s text', () => {
  for (const [name, { given, page, main }] of Object.entries(PAGES)) {
    it.each([[1], [1.3], [2]])(`${name}, at %s times`, async (scale) => {
      mockScale = scale;
      const phone = await phoneWith(given);
      await render(wrap(phone.engine, page(phone)));
      // Read: the bones are gone.
      if (main === undefined) await screen.findByText(t('checklist.answersSent'));
      else await screen.findByRole('button', { name: main });
      const parts = partsOf(screen.toJSON());
      const pressed = parts.filter((p) => PRESSED.has(String(p.props.accessibilityRole)));
      expect(pressed.length).toBeGreaterThan(0);
      for (const part of pressed) {
        const { accessibilityLabel: label } = part.props;
        expect((typeof label === 'string' ? label : textOf(part)).trim()).not.toBe('');
      }
      // One title, first of the headers, and every box that is typed in has its name.
      expect(screen.getAllByRole('header').length).toBeGreaterThan(0);
      for (const box of parts.filter((p) => p.type === 'TextInput')) {
        expect(box.props.accessibilityLabel).toEqual(expect.any(String));
      }
      // The main button is once on the page: at the foot, or at twice the text above the work.
      if (main !== undefined) {
        const labels = parts.map((p) => p.props.accessibilityLabel);
        expect(labels.filter((label) => label === main)).toHaveLength(1);
        const scrolled = partsOf(parts.find((p) => p.type === 'RCTScrollView'));
        expect(scrolled.some((p) => p.props.accessibilityLabel === main)).toBe(scale >= 1.6);
      }
      // No map point, no whole number of the customer's phone, no id and no code.
      const words = JSON.stringify(screen.toJSON());
      expect(words).not.toMatch(/26\.5|74\.85/);
      expect(textOf({ type: '', props: {}, children: parts.slice(0, 1) })).not.toMatch(
        /\d{10}|[0-9a-f]{8}-[0-9a-f]{4}|_/,
      );
      await cleanup();
    });
  }
});
