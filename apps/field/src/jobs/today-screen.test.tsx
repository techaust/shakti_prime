import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import logger from '@nozbe/watermelondb/utils/common/logger';
import { Linking } from 'react-native';
import { dayOf, namedDay } from '../dates';
import { t } from '../i18n';
import { createSyncEngine, type SyncEngine } from '../sync/engine';
import { SyncEngineProvider } from '../sync/sync-context';
import {
  ENTITY,
  PERSON,
  checklistRecord,
  fakeOffice,
  materialRecord,
  officeId,
  projectRecord,
  siteRecord,
  slotRecord,
  stepRecord,
  type FakeOffice,
} from '../test/fake-office';
import { memoryDatabase } from '../test/memory-database';
import type { JobSection } from './job-screen';
import { TodayScreen } from './today-screen';

// Today as the person reads it, from what the phone holds. The office's clock stands at 11:30 in
// India on Saturday 28-11-2026.

logger.silence();
let n = 0;

async function engineOf(office: FakeOffice): Promise<SyncEngine> {
  n += 1;
  const engine = createSyncEngine(memoryDatabase(`today-${String(n)}`), office.transport(PERSON), {
    owner: PERSON,
    now: office.now,
  });
  await engine.syncOnce();
  return engine;
}

/** A job at a village with a step, and a visit to it when it has an hour. */
function put(
  office: FakeOffice,
  no: number,
  village: string,
  options: {
    startsAt?: string;
    slot?: Record<string, unknown>;
    project?: Record<string, unknown>;
    site?: Record<string, unknown>;
    step?: string;
  } = {},
) {
  const siteId = officeId();
  const projectId = officeId();
  const stepId = officeId();
  office.put('customer_sites', siteId, {
    ...siteRecord(officeId()),
    village,
    ...options.site,
  });
  office.put('projects', projectId, {
    ...projectRecord(siteId),
    projectNo: `SS/PRJ/2026-27/000${String(no)}`,
    village,
    ...options.project,
  });
  office.put('project_milestones', stepId, stepRecord(projectId, 1, options.step ?? 'install'));
  if (options.startsAt !== undefined) {
    office.put(
      'schedule_slots',
      officeId(),
      slotRecord(projectId, stepId, options.startsAt, options.slot),
    );
  }
  return { projectId, stepId };
}

async function show(office: FakeOffice, props: Partial<Parameters<typeof TodayScreen>[0]> = {}) {
  const engine = await engineOf(office);
  const opened: string[] = [];
  const work: [string, JobSection][] = [];
  const kept = jest.fn();
  await render(
    <SyncEngineProvider value={engine}>
      <TodayScreen
        onOpenJob={(id) => {
          opened.push(id);
        }}
        onOpenWork={(id, section) => {
          work.push([id, section]);
        }}
        onOpenKept={kept}
        now={() => new Date(office.now())}
        {...props}
      />
    </SyncEngineProvider>,
  );
  await waitFor(() => {
    expect(screen.queryByText(t('today.reading'))).toBeNull();
  });
  return { engine, opened, work, kept };
}
const names = () => screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string);

describe('the day', () => {
  it('stands in its hours: the visit done, the sun now, the next one with its work, the later one', async () => {
    const office = fakeOffice();
    office.put('checklists', officeId(), checklistRecord(officeId(), 'install'));
    put(office, 1, 'Pushkar', {
      startsAt: '2026-11-28T03:30:00.000Z',
      slot: { state: 'done', doneAt: '2026-11-28T04:45:00.000Z' },
      step: 'survey',
    });
    const next = put(office, 2, 'Kishangarh', { startsAt: '2026-11-28T07:00:00.000Z' });
    put(office, 3, 'Nasirabad', { startsAt: '2026-11-28T10:00:00.000Z', step: 'handover' });
    const { opened } = await show(office);
    expect(screen.getByText(namedDay(office.now()))).toBeTruthy();
    const day = names().filter((name) => /^\d\d:\d\d/.test(name));
    expect(day).toEqual([
      `09:00, ${t('jobs.stepNames.survey')}, Pushkar, Bhanwar Lal. Done at 10:15. SS/PRJ/2026-27/0001`,
      `12:30, ${t('jobs.stepNames.install')}, Kishangarh, Bhanwar Lal, To do: the checklist. SS/PRJ/2026-27/0002`,
      `15:30, ${t('jobs.stepNames.handover')}, Nasirabad, Bhanwar Lal, SS/PRJ/2026-27/0003`,
    ]);
    expect(screen.getByText('11:30')).toBeTruthy();
    expect(screen.getByText('Now. Allow 20 minutes to get to Kishangarh.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^12:30/ }));
    expect(opened).toEqual([next.projectId]);
  });

  const HOURS: [what: string, startsAt: string, slot: Record<string, unknown>, words: string][] = [
    [
      'with no travel planned, says only that it is now',
      '2026-11-28T07:00:00.000Z',
      { travelMin: null },
      'Now.',
    ],
    [
      'in a visit, says until when it is',
      '2026-11-28T05:30:00.000Z',
      {},
      'Now. This visit is until 13:00.',
    ],
    [
      'late in one, says until when it was',
      '2026-11-28T03:30:00.000Z',
      {},
      'Now. This visit was until 11:00.',
    ],
    [
      'with all done, says so',
      '2026-11-28T03:30:00.000Z',
      { state: 'done', doneAt: '2026-11-28T04:45:00.000Z' },
      'Now. Every visit of today is done.',
    ],
  ];
  it.each(HOURS)('%s', async (_what, startsAt, slot, words) => {
    const office = fakeOffice();
    put(office, 1, 'Kishangarh', { startsAt, slot });
    await show(office);
    expect(screen.getByText(words)).toBeTruthy();
  });

  it('moves with the clock, with nothing pressed', async () => {
    const office = fakeOffice();
    put(office, 1, 'Kishangarh', { startsAt: '2026-11-28T06:00:30.000Z' });
    const ticks: (() => void)[] = [];
    const timer = jest.spyOn(globalThis, 'setInterval').mockImplementation((run) => {
      ticks.push(run);
      return 0;
    });
    await show(office);
    timer.mockRestore();
    expect(screen.getByText('Now. Allow 20 minutes to get to Kishangarh.')).toBeTruthy();
    office.advance(60_000);
    await act(() => {
      for (const tick of ticks) tick();
    });
    expect(screen.getByText('Now. This visit is until 13:30.')).toBeTruthy();
  });

  it('says why a visit has nothing to do: its job is on hold', async () => {
    const office = fakeOffice();
    put(office, 1, 'Kishangarh', {
      startsAt: '2026-11-28T07:00:00.000Z',
      project: { state: 'on_hold', holdReason: 'The customer is away.' },
    });
    await show(office);
    expect(screen.getByText('On hold: The customer is away.')).toBeTruthy();
  });
});

describe("the next visit's buttons", () => {
  it('open the way there and the job', async () => {
    const office = fakeOffice();
    const { projectId } = put(office, 1, 'Kishangarh', { startsAt: '2026-11-28T07:00:00.000Z' });
    const maps = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
    const { opened } = await show(office);
    const place = 'Bhanwar Lal, Kishangarh';
    await fireEvent.press(screen.getByRole('button', { name: t('today.directionsTo', { place }) }));
    expect(maps).toHaveBeenCalledWith(expect.stringMatching(/^geo:26\.500000,74\.850000/));
    await fireEvent.press(screen.getByRole('button', { name: t('today.openJobOf', { place }) }));
    expect(opened).toEqual([projectId]);
  });

  it('put the way there first until the visit starts, and the job from then on', async () => {
    const order = () => names().filter((name) => name.endsWith('Bhanwar Lal, Kishangarh'));
    for (const [startsAt, first] of [
      ['2026-11-28T06:00:01.000Z', 'Directions to Bhanwar Lal, Kishangarh'],
      ['2026-11-28T06:00:00.000Z', 'Open the job of Bhanwar Lal, Kishangarh'],
    ] as const) {
      const office = fakeOffice();
      put(office, 1, 'Kishangarh', { startsAt });
      await show(office);
      expect(order()[0]).toBe(first);
      expect(order()).toHaveLength(2);
      await screen.unmount();
    }
  });

  it('are the job alone when the phone does not know the way', async () => {
    const office = fakeOffice();
    const nowhere = {
      village: null,
      tehsil: null,
      district: null,
      pin: null,
      lat: null,
      lng: null,
    };
    put(office, 1, 'Kishangarh', { startsAt: '2026-11-28T07:00:00.000Z', site: nowhere });
    await show(office);
    expect(screen.queryByText(t('jobs.directions'))).toBeNull();
    expect(screen.getByText(t('today.open'))).toBeTruthy();
  });
});

describe('what waits for the person', () => {
  it('is what came back with its reason, and what is on its way, each opened at once', async () => {
    const office = fakeOffice();
    const checklistId = officeId();
    office.put('checklists', officeId(), checklistRecord(checklistId, 'install'));
    const back = put(office, 1, 'Pushkar');
    office.put('qc_inspections', officeId(), {
      entityId: ENTITY,
      projectId: back.projectId,
      milestoneId: back.stepId,
      checklistId,
      state: 'rejected',
      answers: [],
      submittedAt: '2026-11-27T10:00:00.000Z',
      submittedBy: PERSON,
      decidedAt: '2026-11-27T12:00:00.000Z',
      rejectReason: 'The earth pit cover is missing.',
    });
    const sent = put(office, 2, 'Nasirabad');
    office.put('material_issues', officeId(), materialRecord(sent.projectId));
    const { work } = await show(office);
    expect(
      screen.getByText('Bhanwar Lal, Pushkar. Sent back: The earth pit cover is missing.'),
    ).toBeTruthy();
    expect(screen.getByText('Bhanwar Lal, Nasirabad. It left the store at 09:00.')).toBeTruthy();
    await fireEvent.press(
      screen.getByRole('button', {
        name: t('today.openSentBack', { place: 'Bhanwar Lal, Pushkar' }),
      }),
    );
    await fireEvent.press(
      screen.getByRole('button', {
        name: t('today.openDelivery', { place: 'Bhanwar Lal, Nasirabad' }),
      }),
    );
    expect(work).toEqual([
      [back.projectId, { kind: 'checklist', stepKey: 'install' }],
      [sent.projectId, { kind: 'material' }],
    ]);
  });
});

describe('a visit of a day that has passed', () => {
  it('waits for the person until it is marked done, and opens its job', async () => {
    const office = fakeOffice();
    const left = put(office, 1, 'Pushkar', { startsAt: '2026-11-27T05:30:00.000Z' });
    put(office, 2, 'Nasirabad', {
      startsAt: '2026-11-26T05:30:00.000Z',
      slot: { state: 'done', doneAt: '2026-11-26T07:30:00.000Z' },
    });
    put(office, 3, 'Kishangarh', {
      startsAt: '2026-11-26T05:30:00.000Z',
      project: { state: 'on_hold', holdReason: 'Rain.' },
    });
    const { opened } = await show(office);
    expect(screen.getByText(t('today.emptyTitle'))).toBeTruthy();
    expect(screen.getAllByText(t('today.visitLeft'))).toHaveLength(1);
    // The next work stands first, above a day with no visit.
    const page = JSON.stringify(screen.toJSON());
    expect(page.indexOf(t('today.visitLeft'))).toBeLessThan(page.indexOf(t('today.emptyTitle')));
    const place = 'Bhanwar Lal, Pushkar';
    const day = dayOf('2026-11-27T05:30:00.000Z');
    expect(screen.getByText(t('today.visitWasOn', { place, day }))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('today.openJobOf', { place }) }));
    expect(opened).toEqual([left.projectId]);
  });

  it('is never said of the visit of today to the same job', async () => {
    const office = fakeOffice();
    const { projectId, stepId } = put(office, 1, 'Pushkar', {
      startsAt: '2026-11-28T10:00:00.000Z',
    });
    office.put(
      'schedule_slots',
      officeId(),
      slotRecord(projectId, stepId, '2026-11-27T05:30:00.000Z'),
    );
    await show(office);
    expect(screen.getByText(t('today.visitLeft'))).toBeTruthy();
    expect(names().find((name) => name.startsWith('15:30'))).not.toContain(
      t('nextWork.toDo.visitDone'),
    );
  });
});

describe('a day with no visit', () => {
  it('names the next one the phone holds, and opens its job', async () => {
    const office = fakeOffice();
    put(office, 1, 'Pushkar', { startsAt: '2026-12-03T04:30:00.000Z' });
    const soon = put(office, 2, 'Nasirabad', { startsAt: '2026-11-30T05:30:00.000Z' });
    const { opened } = await show(office);
    expect(screen.getByText(t('today.emptyTitle'))).toBeTruthy();
    expect(
      screen.getByText(
        `Your next one is on ${dayOf('2026-11-30T05:30:00.000Z')} at 11:00, with Bhanwar Lal, Nasirabad.`,
      ),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: t('today.openThatJob') }));
    expect(opened).toEqual([soon.projectId]);
  });

  it('still lists the jobs, one on hold with its state, and never a finished one', async () => {
    const office = fakeOffice();
    put(office, 1, 'Pushkar', { project: { state: 'on_hold', holdReason: 'Rain.' } });
    put(office, 2, 'Nasirabad', { project: { state: 'completed' } });
    await show(office);
    expect(screen.getByText(t('today.emptyBody'))).toBeTruthy();
    expect(names()).toEqual([
      `Bhanwar Lal, Pushkar, SS/PRJ/2026-27/0001, ${t('jobs.state.on_hold')}`,
    ]);
  });
});

describe('with no signal', () => {
  it('says how many changes are kept, in one strip that opens them', async () => {
    const office = fakeOffice();
    const { projectId, stepId } = put(office, 1, 'Kishangarh');
    const { engine, kept } = await show(office, { offline: true });
    expect(screen.getByText(t('today.nothingKept'))).toBeTruthy();
    office.setOnline(false);
    await act(async () => {
      await engine.enqueue({
        name: 'projects.milestone.complete',
        collection: 'project_milestones',
        recordId: stepId,
        input: { projectId, milestoneKey: 'install' },
      });
    });
    const strip = await screen.findByRole('button', {
      name: 'No signal. 1 change is kept on this phone.',
    });
    await fireEvent.press(strip);
    expect(kept).toHaveBeenCalledTimes(1);
  });

  it('is not said when there is one', async () => {
    const office = fakeOffice();
    put(office, 1, 'Kishangarh');
    await show(office);
    expect(screen.queryByText(t('today.noSignal'))).toBeNull();
  });
});
