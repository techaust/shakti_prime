// @vitest-environment jsdom
import { newId, type EmployeeDto } from '@shakti/contracts';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PERSON_HEADING } from '../../screens/leaving';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';

// The acts on a person's last day, on their page (docs/03-roadmap-appendix/phase5.md §6.4): which
// question each opens and what it sends, and where the keyboard is once the button that was
// pressed has gone. The page as each reader has it is `staff-pages.test.tsx`.

const actions = vi.hoisted(() => ({
  deactivateEmployee: vi.fn(),
  readLastDayVisits: vi.fn(),
  reinstateEmployee: vi.fn(),
  cancelLeaving: vi.fn(),
}));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('../../actions/hr', () => actions);
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const { LastDayAhead, PersonLeaving, PutBack } = await import('./person-leaving');
const { PersonMore } = await import('./person-more');

const ID = newId();
const NAME = 'Mohan Lal';
type State = Pick<EmployeeDto, 'active' | 'leftOn'>;
const HERE: State = { active: true, leftOn: null };
const LEAVES: State = { active: true, leftOn: '2027-01-31' };
const LEFT: State = { active: false, leftOn: '2026-11-30' };

/** The person's page: its header, its band, and what the read says of their last day. */
function Page({ first, signIn = 'open' }: { first: State; signIn?: 'open' | 'none' }) {
  const [state, setState] = useState(first);
  useEffect(() => {
    const read = (event: Event) => {
      setState((event as CustomEvent<State>).detail);
    };
    window.addEventListener('read-again', read);
    return () => {
      window.removeEventListener('read-again', read);
    };
  }, []);
  const { active, leftOn } = state;
  return (
    <PersonLeaving active={active} leftOn={leftOn}>
      <span id={PERSON_HEADING} tabIndex={-1}>
        {NAME}
      </span>
      {active ? (
        <PersonMore
          employeeId={ID}
          name={NAME}
          leftOn={leftOn}
          balances={[]}
          leaveTypes={[]}
          leaving={{
            leaving: { signIn, someoneTold: true },
            closesItself: false,
            standing: undefined,
            plans: false,
          }}
          companies={{ 1: 'Shakti Supreme' }}
          signInHref={undefined}
        />
      ) : (
        <PutBack
          employeeId={ID}
          name={NAME}
          leftOn={leftOn}
          leaveNotBack={[{ from: '2026-12-07', to: '2026-12-09' }]}
        />
      )}
      {active && leftOn !== null ? (
        <LastDayAhead employeeId={ID} name={NAME} leftOn={leftOn} />
      ) : null}
    </PersonLeaving>
  );
}

const question = () => {
  const found = document.querySelector('[role="alertdialog"]');
  if (found === null) throw new Error('no question is open');
  return found;
};
/** The question is fetched when it is first asked for. */
async function opened() {
  for (let i = 0; i < 50 && document.querySelector('[role="alertdialog"]') === null; i += 1) {
    await settled();
  }
  return question();
}
/** Chooses an item of More, whose menu comes when its button is reached. */
async function fromMore(item: string) {
  const more = document.querySelector<HTMLButtonElement>(`button[aria-label="More about ${NAME}"]`);
  if (more === null) throw new Error('no More');
  await click(more);
  await settled();
  if (document.querySelector('[role="menuitem"]') === null) {
    await acted(() => {
      more.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settled();
  }
  const found = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (i) => i.textContent === item,
  );
  if (found === undefined) throw new Error(`no item "${item}"`);
  await click(found);
  await opened();
}
async function typeDay(value: string) {
  const box = question().querySelector('input');
  if (box === null) throw new Error('no box for the day');
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
/** The page has read itself again, and now says this of the person. */
async function readAgain(state: State) {
  expect(router.refresh).toHaveBeenCalled();
  await acted(() => {
    window.dispatchEvent(new CustomEvent('read-again', { detail: state }));
  });
  await settled();
}

beforeEach(() => {
  vi.clearAllMocks();
  for (const act of Object.values(actions)) act.mockResolvedValue({ ok: true, data: {} });
  actions.readLastDayVisits.mockResolvedValue({ ok: true, data: { visits: [], others: 0 } });
});
afterEach(unmount);

describe('the acts on a last day', () => {
  it('marks as left from More, and leads the keyboard to what undoes it', async () => {
    await mount(<Page first={HERE} />);
    await fromMore('Mark as left');
    expect(question().textContent).toContain(`Mark ${NAME} as left?`);
    await click(button('Mark as left', question()));
    expect(question().textContent).toContain('Type their last day.');
    expect(actions.deactivateEmployee).not.toHaveBeenCalled();
    await typeDay('30-11-2026');
    await click(button('Mark as left', question()));
    await settled();
    expect(actions.deactivateEmployee.mock.calls[0]?.[0]).toEqual({
      id: ID,
      leftOn: '2026-11-30',
      seen: { visits: [], others: 0 },
    });
    await readAgain(LEFT);
    expect(document.activeElement).toBe(button('Put back on the list'));
  });

  it('changes a last day still to come, whose day the question opens with', async () => {
    await mount(<Page first={LEAVES} />);
    await fromMore('Change last day');
    expect(question().querySelector('input')?.value).toBe('31-01-2027');
    await typeDay('20-01-2027');
    await click(button('Change last day', question()));
    await settled();
    expect(actions.deactivateEmployee.mock.calls[0]?.[0]).toEqual({
      id: ID,
      leftOn: '2027-01-20',
      seen: { visits: [], others: 0 },
    });
  });

  it('takes a last day back with one press, and the keyboard is on the name', async () => {
    await mount(<Page first={LEAVES} />);
    await click(button('Take it back'));
    await settled();
    expect(actions.cancelLeaving.mock.calls[0]?.[0]).toEqual({ id: ID });
    await readAgain(HERE);
    expect(document.activeElement?.id).toBe(PERSON_HEADING);
  });

  it('asks before it puts back on the list, naming the leave that does not come back', async () => {
    await mount(<Page first={LEFT} />);
    await click(button('Put back on the list'));
    const words = (await opened()).textContent;
    expect(words).toContain('07-12-2026 to 09-12-2026');
    expect(words).toContain('after their last day on 30-11-2026');
  });

  it('leads to the form to link a sign-in where the record has none', async () => {
    await mount(<Page first={HERE} signIn="none" />);
    await fromMore('Mark as left');
    await click(button('Link their sign-in', question()));
    expect(router.push).toHaveBeenCalledWith(`/hr/people/${ID}/edit?for=sign-in`);
  });
});
