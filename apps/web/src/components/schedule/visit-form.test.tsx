// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { visitAssignees } from '../../screens/visit-form-reads';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { VisitForm } from './visit-form';

const actions = vi.hoisted(() => ({
  checkScheduleVisit: vi.fn(),
  listCrews: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  scheduleBoard: vi.fn(() => Promise.resolve({ ok: false, error: 'internal' })),
  suggestScheduleSlots: vi.fn(),
  visitBookedCheck: vi.fn(() => Promise.resolve({ ok: true, data: { answer: 'no_chat' } })),
}));
vi.mock('../../actions/schedule', () => actions);
vi.mock('../../actions/visits', () => ({ bookVisit: vi.fn() }));
vi.mock('../../actions/projects', () => ({ listProjectPeople: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects/schedule',
  useSearchParams: () => new URLSearchParams(),
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

const ENGINEER = '01990000-0000-7000-8000-00000000f501';
const MANAGER = '01990000-0000-7000-8000-00000000f502';
const CREW = '01990000-0000-7000-8000-00000000f503';
const PROJECT = '01990000-0000-7000-8000-00000000f504';
const LEFT = '01990000-0000-7000-8000-00000000f507';
const WAITS = '01990000-0000-7000-8000-00000000f508';
const ARCHIVED = '01990000-0000-7000-8000-00000000f506';
const people: Parameters<typeof visitAssignees>[0]['people'] = [
  { id: ENGINEER, name: 'Ravi Meena', roleKey: 'field_engineer', standing: 'goes' },
  { id: MANAGER, name: 'Sanjay Rathi', roleKey: null, standing: 'goes' },
  { id: LEFT, name: 'Mohan Lal', roleKey: 'field_engineer', standing: 'left' },
  { id: WAITS, name: 'Devi Singh', roleKey: 'field_engineer', standing: 'no_sign_in' },
];
const crews = [{ id: CREW, name: 'Crew one' }];
const words = en.schedule.form;

/**
 * The people and crews the form's list offers, in order, the one it shows marked: for the visit of
 * `own`, dropped on `droppedOn` when it was.
 */
async function offered(own?: { who: string; name: string }, droppedOn?: string) {
  const { assignees, names, offers } = visitAssignees({ people, crews, own, droppedOn });
  const who = droppedOn ?? own?.who ?? '';
  await mount(
    <VisitForm
      target={{
        mode: 'move',
        entityId: 1,
        projectId: PROJECT,
        slotId: '01990000-0000-7000-8000-00000000f505',
        visit: {
          startsAt: '2098-06-02T04:30:00.000Z',
          endsAt: '2098-06-02T05:30:00.000Z',
          engineerId: ENGINEER,
          crewId: null,
          state: 'confirmed',
        },
      }}
      title="Move the visit"
      description=""
      back={{ href: '/projects/schedule', label: 'Visit schedule' }}
      plan={{ who: offers(who) ? who : '', day: '2098-06-02', start: '10:00', length: 60 }}
      clashes={[]}
      free={[]}
      holidays={[]}
      today="2098-06-02"
      assignees={assignees}
      names={names}
      beside={null}
    />,
  );
  await settled();
  const list = document.querySelector<HTMLSelectElement>('#visit-who');
  const said = [...(list?.options ?? [])].map(
    (one) => `${one.selected ? '> ' : ''}${one.textContent}`,
  );
  return said;
}

describe('who goes, in the visit form', () => {
  it('shows the visit’s own person, who is no Field Engineer, and adds nobody else', async () => {
    expect(await offered({ who: `e:${MANAGER}`, name: 'Sanjay Rathi' })).toEqual([
      words.whoChoose,
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
  });

  it('shows the person a clashing drop asked for, and keeps the visit’s own', async () => {
    const manager = { who: `e:${MANAGER}`, name: 'Sanjay Rathi' };
    const engineer = { who: `e:${ENGINEER}`, name: 'Ravi Meena' };
    expect(await offered(engineer, manager.who)).toEqual([
      words.whoChoose,
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
    await unmount();
    expect(await offered(manager, engineer.who)).toEqual([
      words.whoChoose,
      '> Ravi Meena',
      'Sanjay Rathi',
      'Crew one',
    ]);
  });

  it.each([
    { who: `c:${ARCHIVED}`, name: 'Crew two', shown: '> Crew two, archived' },
    { who: `e:${LEFT}`, name: 'Mohan Lal', shown: '> Mohan Lal, cannot go on visits here' },
    // Invited and not in yet, or stopped for a day: they have not left.
    { who: `e:${WAITS}`, name: 'Devi Singh', shown: '> Devi Singh, cannot sign in yet' },
  ])('marks its own that can go on no visit, and asks for another: $name', async (c) => {
    expect(await offered({ who: c.who, name: c.name })).toContain(c.shown);
    // Whole under the box as well, too narrow for it on a phone; nobody is said to be told by name.
    expect(document.body.textContent.split(c.shown.slice(2))).toHaveLength(3);
    expect(document.body.textContent).not.toContain(`${c.name} is told`);
    await click(button(words.submitMove));
    expect(document.body.textContent).toContain(words.whoGone);
    expect(actions.checkScheduleVisit).not.toHaveBeenCalled();
  });

  it('offers a visit of an engineer or a crew the same people once', async () => {
    expect(await offered({ who: `e:${ENGINEER}`, name: 'Ravi Meena' })).toEqual([
      words.whoChoose,
      '> Ravi Meena',
      'Crew one',
    ]);
    await unmount();
    expect(await offered({ who: `c:${CREW}`, name: 'Crew one' })).toEqual([
      words.whoChoose,
      'Ravi Meena',
      '> Crew one',
    ]);
  });

  it('offers a new visit the engineers who work here and the crews, with nobody chosen', async () => {
    expect(await offered()).toEqual([`> ${words.whoChoose}`, 'Ravi Meena', 'Crew one']);
    await unmount();
    // Dropped on a row of the board that can take no visit since: nobody is chosen for it.
    expect(await offered(undefined, `c:${ARCHIVED}`)).toContain(`> ${words.whoChoose}`);
  });

  it('says before a booked visit is moved that the customer is to be called', async () => {
    await offered({ who: `e:${ENGINEER}`, name: 'Ravi Meena' });
    expect(document.body.textContent).toContain(en.projects.customerTold.no_chat);
    expect(actions.visitBookedCheck).toHaveBeenCalledWith({ entityId: 1, projectId: PROJECT });
  });
});
