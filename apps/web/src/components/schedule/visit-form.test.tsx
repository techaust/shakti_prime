// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { visitAssignees } from '../../screens/visit-form-reads';
import { mount, settled, unmount } from '../../testing/mount';
import { VisitForm } from './visit-form';

vi.mock('../../actions/schedule', () => ({
  checkScheduleVisit: vi.fn(),
  listCrews: vi.fn(),
  moveSlot: vi.fn(),
  proposeSlot: vi.fn(),
  scheduleBoard: vi.fn(() => Promise.resolve({ ok: false, error: 'internal' })),
  suggestScheduleSlots: vi.fn(),
}));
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
});

const ENGINEER = '01990000-0000-7000-8000-00000000f501';
const MANAGER = '01990000-0000-7000-8000-00000000f502';
const CREW = '01990000-0000-7000-8000-00000000f503';
const PROJECT = '01990000-0000-7000-8000-00000000f504';
const ARCHIVED = '01990000-0000-7000-8000-00000000f506';
const people = [
  { id: ENGINEER, name: 'Ravi Meena', roleKey: 'field_engineer' as const },
  { id: MANAGER, name: 'Sanjay Rathi', roleKey: null },
];
const crews = [{ id: CREW, name: 'Crew one' }];
const { whoChoose } = en.schedule.form;

/**
 * The people and crews the form's list offers, in order, the one it shows marked: for the visit of
 * `own`, dropped on `droppedOn` when it was.
 */
async function offered(own?: { who: string; name: string }, droppedOn?: string) {
  const { assignees, names } = visitAssignees({ people, crews, own, droppedOn });
  await mount(
    <VisitForm
      target={{
        mode: 'move',
        entityId: 1,
        projectId: PROJECT,
        slotId: '01990000-0000-7000-8000-00000000f505',
        confirmed: true,
      }}
      title="Move the visit"
      description=""
      back={{ href: '/projects/schedule', label: 'Visit schedule' }}
      plan={{ who: droppedOn ?? own?.who ?? '', day: '2098-06-02', start: '10:00', length: 60 }}
      clashes={[]}
      free={[]}
      today="2098-06-02"
      assignees={assignees}
      names={names}
      customer="Meera Devi"
      beside={null}
    />,
  );
  await settled();
  const list = document.querySelector<HTMLSelectElement>('#visit-who');
  return [...(list?.options ?? [])].map((one) => `${one.selected ? '> ' : ''}${one.textContent}`);
}

describe('who goes, in the visit form', () => {
  it('shows the visit’s own person, who is no Field Engineer, and adds nobody else', async () => {
    expect(await offered({ who: `e:${MANAGER}`, name: 'Sanjay Rathi' })).toEqual([
      whoChoose,
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
  });

  it('shows the person a clashing drop asked for, and keeps the visit’s own', async () => {
    const manager = { who: `e:${MANAGER}`, name: 'Sanjay Rathi' };
    const engineer = { who: `e:${ENGINEER}`, name: 'Ravi Meena' };
    expect(await offered(engineer, manager.who)).toEqual([
      whoChoose,
      'Ravi Meena',
      '> Sanjay Rathi',
      'Crew one',
    ]);
    await unmount();
    expect(await offered(manager, engineer.who)).toEqual([
      whoChoose,
      '> Ravi Meena',
      'Sanjay Rathi',
      'Crew one',
    ]);
  });

  it('shows a crew archived since, by the name the visit’s page gives', async () => {
    expect(await offered({ who: `c:${ARCHIVED}`, name: 'Crew two' })).toEqual([
      whoChoose,
      'Ravi Meena',
      'Crew one',
      '> Crew two',
    ]);
  });

  it('offers a visit of an engineer or a crew the same people once', async () => {
    expect(await offered({ who: `e:${ENGINEER}`, name: 'Ravi Meena' })).toEqual([
      whoChoose,
      '> Ravi Meena',
      'Crew one',
    ]);
    await unmount();
    expect(await offered({ who: `c:${CREW}`, name: 'Crew one' })).toEqual([
      whoChoose,
      'Ravi Meena',
      '> Crew one',
    ]);
  });

  it('offers a new visit the engineers and the crews, with nobody chosen', async () => {
    expect(await offered()).toEqual([`> ${whoChoose}`, 'Ravi Meena', 'Crew one']);
  });
});
