import type { BoardSlotDto, ScheduleBoardDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { BoardGrid } from './board-grid';
import { ConflictList } from './conflict-list';
import { ProjectVisits } from '../projects/project-visits';
import { QueuePanel } from './queue-panel';

vi.mock('../../actions/schedule', () => ({}));

// J5's board pieces, rendered with the catalogue: conflicts named in plain words, the grid's
// visits in their cells with their keyboard name, and the queue's Book a visit.
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const ENGINEER = '01990000-0000-7000-8000-00000000c501';
const OTHER_SLOT = '01990000-0000-7000-8000-00000000c502';
const at = (ist: string) => new Date(`${ist}:00+05:30`).toISOString();

const slot: BoardSlotDto = {
  id: '01990000-0000-7000-8000-00000000c503',
  projectId: '01990000-0000-7000-8000-00000000c504',
  milestoneId: '01990000-0000-7000-8000-00000000c505',
  subsidyStage: null,
  projectNo: 'PRJ/0001',
  stepKey: 'survey',
  stepTitle: null,
  customerName: 'Customer',
  village: 'Village',
  engineerId: ENGINEER,
  crewId: null,
  startsAt: at('2026-12-02T10:30'),
  endsAt: at('2026-12-02T11:30'),
  state: 'proposed',
  travelMin: null,
  overrideReason: null,
  conflicts: [],
  lat: null,
  lng: null,
  byAssistant: false,
  byOrchestrator: false,
};

describe('the conflict list', () => {
  it('names each conflict with the person, and the other visit when the board shows it', () => {
    const html = render(
      <ConflictList
        conflicts={[
          {
            kind: 'double_booking',
            personId: ENGINEER,
            slotId: OTHER_SLOT,
            projectNo: 'PRJ/0002',
            unavailabilityId: null,
            unavailabilityKind: null,
            neededMin: null,
            gapMin: null,
          },
          {
            kind: 'unavailable',
            personId: ENGINEER,
            slotId: null,
            projectNo: null,
            unavailabilityId: OTHER_SLOT,
            unavailabilityKind: 'training',
            neededMin: null,
            gapMin: null,
          },
          {
            kind: 'travel_time',
            personId: ENGINEER,
            slotId: '01990000-0000-7000-8000-00000000c599',
            projectNo: null,
            unavailabilityId: null,
            unavailabilityKind: null,
            neededMin: 47,
            gapMin: 16,
          },
        ]}
        nameOf={() => 'Ravi'}
      />,
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('This visit clashes with 3 bookings');
    expect(html).toContain('Ravi already has a visit for PRJ/0002 at this time.');
    expect(html).toContain('Ravi is away at this time (Training).');
    expect(html).toContain(
      'Ravi needs 47 minutes to travel from or to the next visit, and has 16.',
    );
  });
});

describe('the board grid', () => {
  const board: ScheduleBoardDto = {
    firstDay: '2026-11-30',
    days: 7,
    view: 'engineer',
    rows: [{ id: ENGINEER, kind: 'engineer', name: 'Ravi', memberIds: [] }],
    slots: [slot],
    away: [],
    people: [],
    crewMembers: [],
    truncated: false,
  };

  it('puts each visit in its engineer’s day as a button named for the keyboard', () => {
    const html = render(
      <BoardGrid
        board={board}
        columns={[
          '2026-11-30',
          '2026-12-01',
          '2026-12-02',
          '2026-12-03',
          '2026-12-04',
          '2026-12-05',
          '2026-12-06',
        ]}
        columnLabel={(c) => c}
        range="week"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    // Named by what it shows (no label of its own, so axe's label-content rule holds).
    expect(html).not.toContain('aria-label="PRJ/0001');
    expect(html).toMatch(/10:30 to 11:30.*PRJ\/0001.*Village.*Proposed/s);
    expect(html).toContain('<th scope="row"');
    expect(html).toContain('Visits by person and time.');
  });

  it('marks a visit the Project Orchestrator proposed on its own (AG2)', () => {
    const html = render(
      <BoardGrid
        board={{ ...board, slots: [{ ...slot, byOrchestrator: true }] }}
        columns={['2026-12-02']}
        columnLabel={(c) => c}
        range="day"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    expect(html).toMatch(/PRJ\/0001.*Proposed.*Proposed by the Project Orchestrator/s);
    const plain = render(
      <BoardGrid
        board={board}
        columns={['2026-12-02']}
        columnLabel={(c) => c}
        range="day"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    expect(plain).not.toContain('Proposed by the Project Orchestrator');
  });

  it('marks the days of an approved leave, and not the day whose midnight ends it', () => {
    const html = render(
      <BoardGrid
        board={{
          ...board,
          firstDay: '2036-04-07',
          slots: [],
          away: [
            {
              id: OTHER_SLOT,
              personId: ENGINEER,
              // 07-04-2036 to 08-04-2036: midnight to midnight in India.
              startsAt: '2036-04-06T18:30:00.000Z',
              endsAt: '2036-04-08T18:30:00.000Z',
              kind: 'leave',
              ownCompany: true,
            },
          ],
        }}
        columns={['2036-04-07', '2036-04-08', '2036-04-09', '2036-04-10']}
        columnLabel={(c) => c}
        range="week"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    expect(html.match(/>Away</g)).toHaveLength(2);
  });

  it('says so when the company has no engineers', () => {
    const html = render(
      <BoardGrid
        board={{ ...board, rows: [], slots: [] }}
        columns={[]}
        columnLabel={(c) => c}
        range="week"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    expect(html).toContain('No engineers in this company yet.');
  });
});

describe('the queue', () => {
  it('offers Book a visit for each waiting step, named for its project', () => {
    const html = render(
      <QueuePanel
        entityId={1}
        queue={{
          items: [
            {
              projectId: slot.projectId,
              projectNo: 'PRJ/0001',
              milestoneId: slot.milestoneId,
              subsidyStage: null,
              stepKey: 'survey',
              stepTitle: null,
              customerName: null,
              village: null,
              waitingSince: at('2026-11-20T10:00'),
            },
          ],
        }}
        onBook={() => undefined}
      />,
    );
    expect(html).toContain('aria-label="Book a visit for PRJ/0001"');
    expect(html).toContain('Site survey');
    expect(html).toContain('Customer not shown');
  });

  it('names the subsidy stage a PM Surya Ghar project waits at, as its Subsidy tab does', () => {
    const html = render(
      <QueuePanel
        entityId={1}
        queue={{
          items: [
            {
              projectId: slot.projectId,
              projectNo: 'PRJ/0003',
              milestoneId: null,
              subsidyStage: 'qc',
              stepKey: 'qc',
              stepTitle: null,
              customerName: null,
              village: null,
              waitingSince: at('2026-11-20T10:00'),
            },
          ],
        }}
        onBook={() => undefined}
      />,
    );
    expect(html).toContain('aria-label="Book a visit for PRJ/0003"');
    expect(html).toContain('Quality check');
  });
});

describe('a crew visit in a member’s row, and time away of another company', () => {
  it('shows the crew’s visit read only in its member’s row', () => {
    const crewId = '01990000-0000-7000-8000-00000000c506';
    const html = render(
      <BoardGrid
        board={{
          firstDay: '2026-11-30',
          days: 7,
          view: 'engineer',
          rows: [{ id: ENGINEER, kind: 'engineer', name: 'Ravi', memberIds: [] }],
          slots: [{ ...slot, engineerId: null, crewId }],
          away: [],
          people: [],
          crewMembers: [{ crewId, memberIds: [ENGINEER] }],
          truncated: false,
        }}
        columns={['2026-12-02']}
        columnLabel={(c) => c}
        range="week"
        onOpen={() => undefined}
        onDrop={() => undefined}
      />,
    );
    expect(html).toMatch(/10:30 to 11:30.*PRJ\/0001.*With a crew/s);
    expect(html).toContain('With a crew');
    // Not draggable from a member's row: dnd-kit's role description is absent.
    expect(html).not.toContain('aria-roledescription');
  });

  it('names another company’s time away without its kind', () => {
    const html = render(
      <ConflictList
        conflicts={[
          {
            kind: 'unavailable',
            personId: ENGINEER,
            slotId: null,
            projectNo: null,
            unavailabilityId: OTHER_SLOT,
            unavailabilityKind: null,
            neededMin: null,
            gapMin: null,
          },
        ]}
        nameOf={() => 'Ravi'}
      />,
    );
    expect(html).toContain('Ravi is away at this time.');
    expect(html).not.toContain('Leave');
  });
});

describe('the clash text of a visit booked from the queue', () => {
  it('names the other visit’s project the check answered, and only by its time when none is given', () => {
    const clash = {
      kind: 'double_booking' as const,
      personId: ENGINEER,
      slotId: OTHER_SLOT,
      unavailabilityId: null,
      unavailabilityKind: null,
      neededMin: null,
      gapMin: null,
    };
    // As `checkScheduleVisit()` answers the queue's form: the project named by the server, with no
    // board read on that tab.
    const named = render(
      <ConflictList
        conflicts={[{ ...clash, projectNo: 'JRN/PRJ/2098-99/0051' }]}
        nameOf={() => 'Ravi Meena'}
      />,
    );
    expect(named).toContain(
      'Ravi Meena already has a visit for JRN/PRJ/2098-99/0051 at this time.',
    );
    // Another company's visit: no project, its time alone.
    const unnamed = render(
      <ConflictList conflicts={[{ ...clash, projectNo: null }]} nameOf={() => 'Ravi Meena'} />,
    );
    expect(unnamed).toContain('Ravi Meena already has a visit at this time.');
  });
});

describe('what a project’s page says of its visits', () => {
  const visit = {
    id: slot.id,
    subsidyStage: null,
    stepKey: 'survey',
    stepTitle: null,
    who: 'Ravi',
    startsAt: slot.startsAt,
    endsAt: slot.endsAt,
    state: 'confirmed' as const,
  };
  const page = {
    projectId: slot.projectId,
    projectNo: slot.projectNo,
    next: null,
    passed: [],
  };

  it('says who comes and when, and that a proposed visit is not booked yet', () => {
    const html = render(
      <ProjectVisits
        visits={{
          ...page,
          open: [
            visit,
            {
              ...visit,
              id: OTHER_SLOT,
              subsidyStage: 'net_metering',
              stepKey: 'net_metering',
              who: null,
              state: 'proposed',
            },
          ],
          lastDone: null,
        }}
      />,
    );
    expect(html).toContain(
      'Site survey: a visit is booked for 02-12-2026, 10:30 to 11:30, with Ravi.',
    );
    expect(html).toContain(
      'Net meter: a visit is proposed for 02-12-2026, 10:30 to 11:30, with someone. It still needs to be confirmed.',
    );
    expect(html).not.toContain('No visit is booked.');
  });

  it('says that none is booked, with the last one done', () => {
    const none = render(<ProjectVisits visits={{ ...page, open: [], lastDone: null }} />);
    expect(none).toContain('No visit is booked.');
    const done = render(
      <ProjectVisits visits={{ ...page, open: [], lastDone: { ...visit, state: 'done' } }} />,
    );
    expect(done).toContain('No visit is booked.');
    expect(done).toContain(
      'Site survey: the last visit was on 02-12-2026, 10:30 to 11:30, with Ravi.',
    );
  });

  it('says that a visit’s time has passed with nothing recorded, never that it is booked', () => {
    const html = render(
      <ProjectVisits
        visits={{
          ...page,
          open: [],
          passed: [visit, { ...visit, id: OTHER_SLOT, state: 'proposed' }],
          lastDone: null,
        }}
      />,
    );
    expect(html).toContain('No visit is booked.');
    expect(html).toContain(
      'Site survey: the visit of 02-12-2026, 10:30 to 11:30, with Ravi has passed and is not recorded as done.',
    );
    expect(html).toContain(
      'Site survey: the visit proposed for 02-12-2026, 10:30 to 11:30, with Ravi has passed and was never confirmed.',
    );
    expect(html).not.toContain('a visit is booked');
    expect(html).not.toContain('still needs to be confirmed');
  });

  it('of an ended project names each visit left booked and where to cancel it, else says nothing', () => {
    const left = render(
      <ProjectVisits ended visits={{ ...page, open: [visit], lastDone: null }} />,
    );
    expect(left).toContain(
      'Site survey: a visit is booked for 02-12-2026, 10:30 to 11:30, with Ravi.',
    );
    expect(left).toContain(
      'This project has ended, but this visit is still on the visit schedule. Cancel it there if nobody is going.',
    );
    const two = render(
      <ProjectVisits
        ended
        visits={{ ...page, open: [visit, { ...visit, id: OTHER_SLOT }], lastDone: null }}
      />,
    );
    expect(two).toContain(
      'This project has ended, but these visits are still on the visit schedule. Cancel them there if nobody is going.',
    );
    const none = render(
      <ProjectVisits ended visits={{ ...page, open: [], lastDone: { ...visit, state: 'done' } }} />,
    );
    expect(none).toBe('');
  });
});
