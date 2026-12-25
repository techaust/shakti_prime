// @vitest-environment jsdom
import { newId, type EmployeeDto, type EmployeeFormFacts } from '@shakti/contracts';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import type { PersonChoices } from './person-choices';

// Two HR Admins on one person's form (docs/runs/phase7/vs-people-hr.md, review finding 3): the
// save sends what the form was opened with, and when somebody else saved meanwhile the form says
// what changed, fills it into the boxes nobody typed in, and sends that the next time. That the
// command refuses it is proved on Postgres (`employee-form.test.ts` of `packages/domain`).

const actions = vi.hoisted(() => ({
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  getHrChoices: vi.fn(),
  listAttendanceSites: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('../../actions/hr', () => actions);
vi.mock('../../actions/attendance', () => ({ listAttendanceSites: actions.listAttendanceSites }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/hr/people',
  useSearchParams: () => new URLSearchParams(),
}));
// The form's page measures its header and its bar; here nothing has a size.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = vi.fn();
    disconnect = vi.fn();
  },
);
const { PersonForm } = await import('./employee-form');

const [PERSON, BOSS, NEW_BOSS, SHIFT] = [newId(), newId(), newId(), newId()];
const employee: EmployeeDto = {
  id: PERSON,
  entityId: 3,
  userId: null,
  name: 'Mohan Lal',
  phone: null,
  managerId: BOSS,
  shiftId: SHIFT,
  office: null,
  joinedOn: '2025-04-01',
  active: true,
  leftOn: null,
};
const OPENED: EmployeeFormFacts = {
  userId: null,
  name: 'Mohan Lal',
  phone: null,
  managerId: BOSS,
  shiftId: SHIFT,
  office: null,
  joinedOn: '2025-04-01',
};
const choices: PersonChoices = {
  shifts: [{ id: SHIFT, name: 'Office' }],
  managers: [{ id: BOSS, name: 'Meena Joshi', leave: true, claims: true }],
  people: [],
  decidesInPlace: [],
  hrSignIns: [],
  offices: ['Head office', 'Jodhpur hub'],
};
const NOW: EmployeeFormFacts = {
  ...OPENED,
  phone: '+919811100022',
  managerId: NEW_BOSS,
  office: 'Jodhpur hub',
};
const refusal = {
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: ['phone', 'managerId', 'office'],
    by: { kind: 'person', name: 'Kavita Rao' },
    at: '2026-12-24T11:20:00.000Z',
    now: NOW,
  },
};

const form = (over: Partial<EmployeeDto> = {}) => (
  <PersonForm
    employee={{ ...employee, ...over }}
    saved={{ shiftName: 'Office', managerName: 'Meena Joshi' }}
    companies={[]}
    first={3}
    choices={choices}
  />
);
const control = (id: string) =>
  document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
async function write(id: string, value: string) {
  const box = control(id);
  if (box === null) throw new Error(`no box ${id}`);
  await acted(() => {
    const proto = Object.getPrototypeOf(box) as object;
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(box, value);
    box.dispatchEvent(
      new Event(box instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }),
    );
  });
}
async function save() {
  await click(button('Save the details'));
  await settled();
}
const sent = (call: number) =>
  actions.updateEmployee.mock.calls[call]?.[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  actions.getHrChoices.mockResolvedValue({
    ok: true,
    data: { ...choices, managers: [...choices.managers, { id: NEW_BOSS, name: 'Ramesh Vyas' }] },
  });
  actions.listAttendanceSites.mockResolvedValue({ ok: true, data: { sites: [] } });
});
afterEach(unmount);

describe('a person’s form that somebody else saved meanwhile', () => {
  it('says what changed and by whom, takes it into the untouched boxes, and keeps what was typed', async () => {
    actions.updateEmployee.mockResolvedValueOnce(refusal);
    actions.updateEmployee.mockResolvedValueOnce({ ok: true, data: employee });
    await mount(form());
    await write('person-name', 'Mohan Lal Suthar');
    await write('person-office', 'Head office');
    await save();
    expect(sent(0)).toEqual({
      ...OPENED,
      id: PERSON,
      name: 'Mohan Lal Suthar',
      office: 'Head office',
      seen: OPENED,
    });

    const page = document.body.textContent;
    expect(page).toContain('This changed while it was open on your screen');
    expect(page).toContain('by Kavita Rao');
    // Each as people read it: a name and not an id, though the new manager was in no list here.
    expect(page).toContain('Ramesh Vyas');
    expect(page).toContain('98111 00022');
    expect(page).not.toContain(NEW_BOSS);
    expect(router.push).not.toHaveBeenCalled();
    expect(control('person-phone')?.value).toContain('9811100022');
    expect(control('person-manager')?.value).toBe(NEW_BOSS);
    // The two boxes the reader wrote in stand as written, the one that both changed too.
    expect(control('person-name')?.value).toBe('Mohan Lal Suthar');
    expect(control('person-office')?.value).toBe('Head office');

    await save();
    expect(sent(1)).toEqual({
      ...NOW,
      id: PERSON,
      name: 'Mohan Lal Suthar',
      office: 'Head office',
      seen: NOW,
    });
    expect(router.push).toHaveBeenCalledWith(`/hr/people/${PERSON}`);
  });

  it('sends what it was opened with, though the page is read again under it', async () => {
    actions.updateEmployee.mockResolvedValue({ ok: true, data: employee });
    await mount(<Reread />);
    await click(button('Read again'));
    await write('person-office', 'Head office');
    await save();
    expect(sent(0)).toMatchObject({ phone: null, seen: OPENED });
  });
});

/** The page above the form, read again while it is open: somebody gave a number meanwhile. */
function Reread() {
  const [again, setAgain] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setAgain(true);
        }}
      >
        Read again
      </button>
      {form(again ? { phone: '+919811100022' } : {})}
    </>
  );
}
