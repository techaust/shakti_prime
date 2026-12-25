// @vitest-environment jsdom
import type { ProjectStaffDto, SubsidyFlowDto } from '@shakti/contracts';
import type { Route } from 'next';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  again as drawAgain,
  button,
  click,
  mount,
  settled,
  typeIn,
  unmount,
} from '../../testing/mount';
import { AnswerForm } from './answer-form';
import { ChargeForm } from './charge-form';
import { DetailsForm } from './details-form';
import { PeopleForm } from './people-form';
import { SendForm } from './send-form';

// What a form of a project saves is what its boxes show (docs/runs/phase7/vs-projects.md, finding
// S1): a box drawn afresh, or one with no choice for the value it holds, may never say another
// thing than the form sends.

const actions = vi.hoisted(() => ({
  approveSubsidyGate: vi.fn(),
  rejectSubsidyGate: vi.fn(),
  submitSubsidyGate: vi.fn(),
  resubmitSubsidyGate: vi.fn(),
  updateSubsidyApplication: vi.fn(),
}));
const assignProject = vi.hoisted(() => vi.fn());
const addCostLine = vi.hoisted(() => vi.fn());
vi.mock('../../actions/subsidy', () => actions);
vi.mock('../../actions/projects', () => ({ assignProject }));
vi.mock('../../actions/project-board', () => ({ loadProjectStaff: vi.fn() }));
vi.mock('../../actions/project-qc', () => ({ addCostLine }));
vi.mock('./gate-pack', () => ({ GatePack: () => null }));
vi.mock('../shell/form-page', () => ({
  FormPage: ({ children, save }: { children: ReactNode; save: ReactNode }) => (
    <>
      {children}
      {save}
    </>
  ),
}));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
  usePathname: () => '/projects',
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const project = { entityId: 1, id: id(1) };
const back = { href: '/projects' as Route, label: 'Suresh Jat, Chomu' };
const TODAY = '2026-12-24';
const SENT_AT = '2026-12-20T05:00:00.000Z';
const FLOW = {
  portalApplicationNo: 'NP-1',
  consumerNo: 'C/22',
  discom: 'JVVNL',
  sanctionedLoadKw: '5.00',
  sanctionedLoadLockedAt: null,
  loadEnhancementRequired: false,
  registeredOn: '2026-11-02',
  feasibilityApprovedOn: null,
  netMeterInstalledOn: null,
  inspectedOn: null,
  stage: 'portal_registration',
  gates: [],
} as unknown as SubsidyFlowDto;
const STAFF: ProjectStaffDto = {
  people: [{ id: id(8), name: 'Asha', roleKey: 'field_engineer', projects: 1, away: null }],
  more: false,
  visitDay: null,
  now: { owner: null, people: [] },
};

const box = (label: string): HTMLInputElement | HTMLSelectElement => {
  const found = [...document.querySelectorAll('label')].find((l) => l.textContent === label);
  const control = document.getElementById(found?.htmlFor ?? '');
  if (!(control instanceof HTMLInputElement || control instanceof HTMLSelectElement)) {
    throw new Error(`no box "${label}"`);
  }
  return control;
};
/** The words a box shows: a list's are those of the choice it stands on. */
const shows = (label: string) => {
  const control = box(label);
  return control instanceof HTMLSelectElement
    ? control.selectedOptions[0]?.textContent
    : control.value;
};
async function type(label: string, text: string): Promise<void> {
  const control = box(label);
  const proto =
    control instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await acted(() => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(control, text);
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
async function choose(label: string): Promise<void> {
  const radio = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(
    (input) => input.closest('label')?.textContent.startsWith(label) === true,
  );
  if (radio === undefined) throw new Error(`no choice "${label}"`);
  await click(radio);
}
const sent = (action: ReturnType<typeof vi.fn>) => action.mock.calls.at(-1)?.[0] as unknown;

// jsdom scrolls nothing; a form brings its refusal into view.
Element.prototype.scrollIntoView = () => undefined;

beforeEach(() => {
  for (const action of [...Object.values(actions), assignProject, addCostLine]) {
    action.mockReset().mockResolvedValue({ ok: false, error: 'conflict' });
  }
});
afterEach(unmount);

describe('what a form of a project saves is what its boxes show', () => {
  const words = en.projects;

  const answer = (own = false) =>
    mount(
      <AnswerForm
        project={project}
        gate={{ id: id(2), gate: 'portal_registration', submittedAt: SENT_AT }}
        own={own}
        load={null}
        papers={{ missing: '', href: '/projects' }}
        sent=""
        today={TODAY}
        back={back}
      />,
    );

  it('the answer’s day stays the one typed when the answer is changed and changed back', async () => {
    await answer();
    expect(shows(words.answer.day)).toBe('24-12-2026');
    await type(words.answer.day, '15-12-2026');
    await choose(words.answer.returned);
    await choose(words.answer.approved);
    expect(shows(words.answer.day)).toBe('15-12-2026');
    await click(button(words.answer.saveApproved));
    await settled();
    expect(sent(actions.approveSubsidyGate)).toMatchObject({ answeredOn: '2026-12-15' });
  });

  it('a day half typed is empty when its box is drawn afresh, and is asked for', async () => {
    await answer();
    await type(words.answer.day, '15-12');
    await choose(words.answer.returned);
    await choose(words.answer.approved);
    expect(shows(words.answer.day)).toBe('');
    await click(button(words.answer.saveApproved));
    await settled();
    expect(actions.approveSubsidyGate).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(words.answer.wrong.day);
  });

  it('the day the papers were handed in', async () => {
    await mount(
      <SendForm
        project={project}
        gate={{
          id: id(2),
          gate: 'portal_registration',
          state: 'pending',
          rejectionReason: null,
        }}
        papers={{ list: [], href: '/projects' }}
        enterLoad={undefined}
        connection=""
        subtitle=""
        today={TODAY}
        back={back}
      />,
    );
    expect(shows(words.send.dayPortal)).toBe('24-12-2026');
    await click(button(words.send.save));
    await settled();
    expect(sent(actions.submitSubsidyGate)).toMatchObject({ handedInOn: TODAY });
  });

  it('every portal and bill detail', async () => {
    await mount(<DetailsForm project={project} flow={FLOW} back={back} />);
    const details = en.subsidy.details;
    expect(shows(details.registeredOn)).toBe('02-11-2026');
    expect(shows(details.feasibilityApprovedOn)).toBe('');
    expect(shows(details.sanctionedLoadKw)).toBe('5');
    await type(details.inspectedOn, '20-12-2026');
    await click(button(details.save));
    await settled();
    expect(sent(actions.updateSubsidyApplication)).toMatchObject({
      portalApplicationNo: 'NP-1',
      consumerNo: 'C/22',
      discom: 'JVVNL',
      sanctionedLoadKw: '5',
      registeredOn: '2026-11-02',
      feasibilityApprovedOn: null,
      inspectedOn: '2026-12-20',
    });
  });

  it('a manager whose name could not be read is not shown as nobody', async () => {
    await mount(
      <PeopleForm
        project={project}
        staff={{
          ...STAFF,
          now: { owner: { id: id(9), name: null }, people: [{ id: id(8), name: 'Asha' }] },
        }}
        chosen={[]}
        roles={{ field_engineer: 'Field Engineer' }}
        name="Suresh Jat, Chomu"
        back={back}
      />,
    );
    expect(shows(words.people.manager)).toBe(words.people.someone);
    // The count is of the other projects, and says so.
    expect(document.body.textContent).toContain('Field Engineer, on 1 other project.');
    await click(button(words.people.save));
    await settled();
    expect(sent(assignProject)).toMatchObject({ ownerId: id(9), assigneeIds: [id(8)] });
  });

  it('a contractor chosen, left and come back to is chosen again', async () => {
    await mount(
      <ChargeForm
        entityId={1}
        projectId={id(1)}
        contractors={[{ id: id(5), name: 'Ramesh Works' }]}
        onDone={vi.fn()}
      />,
    );
    const costs = words.costs;
    await type(costs.quantity, '1');
    await type(costs.rate, '100');
    await type(costs.kind, 'contractor');
    await type(costs.contractor, id(5));
    await type(costs.kind, 'labour');
    await type(costs.kind, 'contractor');
    expect(shows(costs.contractor)).toBe(costs.chooseContractor);
    await click(button(costs.saveCharge));
    await settled();
    expect(addCostLine).not.toHaveBeenCalled();
    await type(costs.contractor, id(5));
    await click(button(costs.saveCharge));
    await settled();
    expect(sent(addCostLine)).toMatchObject({ kind: 'contractor', vendorId: id(5) });
  });
});

describe('a form saved as a whole, once a colleague changed what it was opened on', () => {
  const heading = en.common.changed.heading;
  const page = () => document.body.textContent;
  const refusal = (changed: string[], now: object, name = 'Ravi') => ({
    ok: false,
    error: 'changed_since_read',
    asRead: { changed, by: { kind: 'person', name }, at: null, now },
  });

  it('the details: says what changed, follows it in no box that was typed in, and passes next', async () => {
    const details = en.subsidy.details;
    const { portalApplicationNo, consumerNo, discom, sanctionedLoadKw, registeredOn } = FLOW;
    const opened = {
      portalApplicationNo,
      consumerNo,
      discom,
      sanctionedLoadKw,
      loadEnhancementRequired: false,
      registeredOn,
      feasibilityApprovedOn: null,
      netMeterInstalledOn: null,
      inspectedOn: null,
    };
    const now = {
      consumerNo: 'C/99',
      discom: 'AVVNL',
      sanctionedLoadKw: '7.50',
      registeredOn: '2026-11-05',
      inspectedOn: '2026-12-01',
    };
    actions.updateSubsidyApplication.mockResolvedValueOnce(refusal(Object.keys(now), now));
    await mount(<DetailsForm project={project} flow={FLOW} back={back} />);
    await type(details.consumerNo, 'C/mine');
    await type(details.inspectedOn, '20-12-2026');
    await click(button(details.save));
    await settled();
    expect(sent(actions.updateSubsidyApplication)).toMatchObject({ seen: opened });
    expect(document.activeElement?.textContent).toContain(heading);
    expect(page()).toContain('Last changed by Ravi.');
    // What was typed stays; every other box shows the record as it is now.
    expect([shows(details.consumerNo), shows(details.inspectedOn)]).toEqual([
      'C/mine',
      '20-12-2026',
    ]);
    expect([
      shows(details.discom),
      shows(details.sanctionedLoadKw),
      shows(details.registeredOn),
    ]).toEqual(['AVVNL', '7.5', '05-11-2026']);
    actions.updateSubsidyApplication.mockResolvedValue({ ok: true, data: {} });
    await click(button(details.save));
    await settled();
    expect(sent(actions.updateSubsidyApplication)).toMatchObject({
      consumerNo: 'C/mine',
      discom: 'AVVNL',
      sanctionedLoadKw: '7.5',
      registeredOn: '2026-11-05',
      inspectedOn: '2026-12-20',
      seen: { ...opened, ...now },
    });
  });

  it('the people: whom a colleague put on stays on beside whom was ticked here', async () => {
    const { people } = en.projects;
    const [asha, bina, mohan] = [
      { id: id(8), name: 'Asha' },
      { id: id(9), name: 'Bina' },
      { id: id(10), name: 'Mohan' },
    ];
    const now = { owner: mohan, people: [asha, mohan, { id: id(11), name: null }] };
    assignProject.mockResolvedValueOnce(refusal(['owner', 'people'], now));
    await mount(
      <PeopleForm
        project={project}
        staff={{
          ...STAFF,
          people: [asha, bina].map((p) => ({
            ...p,
            roleKey: 'field_engineer',
            projects: 0,
            away: null,
          })),
          now: { owner: null, people: [asha] },
        }}
        chosen={[]}
        roles={{ field_engineer: 'Field Engineer' }}
        name="Suresh Jat, Chomu"
        back={back}
      />,
    );
    const tick = (name: string) => {
      const found = [...document.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find(
        (input) => input.closest('label')?.textContent.startsWith(name) === true,
      );
      if (found === undefined) throw new Error(`no box "${name}"`);
      return found;
    };
    await click(tick('Asha'));
    await click(tick('Bina'));
    await click(button(people.save));
    await settled();
    expect(sent(assignProject)).toMatchObject({
      ownerId: null,
      assigneeIds: [id(9)],
      seen: { owner: null, people: [asha] },
    });
    expect(document.activeElement?.textContent).toContain(heading);
    expect(page()).toContain(`Asha, Mohan, ${people.someone}`);
    expect(shows(people.manager)).toBe('Mohan');
    expect([tick('Asha'), tick('Bina'), tick('Mohan')].map((box) => box.checked)).toEqual([
      false,
      true,
      true,
    ]);
    await click(button(people.save));
    await settled();
    expect(sent(assignProject)).toMatchObject({
      ownerId: id(10),
      assigneeIds: [id(9), id(10), id(11)],
      seen: now,
    });
  });
});

describe('an answer to papers that were sent again meanwhile', () => {
  const { answer } = en.projects;
  const again = '2026-12-23T09:30:00.000Z';
  /** The page as it is read: again once the papers were sent again, with another load or none. */
  function Page() {
    const [load, setLoad] = useState<string | null>('5.00');
    refresh.mockImplementation(() => {
      setLoad(next);
    });
    return (
      <AnswerForm
        project={project}
        gate={{
          id: id(2),
          gate: 'feasibility',
          submittedAt: load === '5.00' ? SENT_AT : again,
        }}
        own={false}
        load={load}
        papers={{ missing: '', href: '/projects' }}
        sent=""
        today={TODAY}
        back={back}
      />
    );
  }
  let next: string | null;
  beforeEach(() => {
    actions.approveSubsidyGate.mockResolvedValueOnce({
      ok: false,
      error: 'changed_since_read',
      asRead: {
        changed: ['submittedAt'],
        by: { kind: 'person', name: 'Ravi' },
        at: again,
        now: { submittedAt: again },
      },
    });
  });
  afterEach(() => {
    refresh.mockReset();
  });

  it('says so, keeps what was typed, shows the new load, and passes with it', async () => {
    next = '7.50';
    await mount(<Page />);
    await type(answer.day, '21-12-2026');
    await type(answer.load, '5');
    await click(button(answer.saveApproved));
    await settled();
    expect(sent(actions.approveSubsidyGate)).toMatchObject({ seen: { submittedAt: SENT_AT } });
    expect(document.activeElement?.textContent).toContain(en.common.changed.heading);
    expect(document.activeElement?.textContent).toContain(answer.papersSent);
    expect([shows(answer.day), shows(answer.load)]).toEqual(['21-12-2026', '5']);
    expect(document.body.textContent).toContain(answer.loadSentWith.replace('{load}', '7.5'));
    await type(answer.load, '7.5');
    actions.approveSubsidyGate.mockResolvedValue({ ok: true, data: {} });
    await click(button(answer.saveApproved));
    await settled();
    expect(sent(actions.approveSubsidyGate)).toMatchObject({
      answeredOn: '2026-12-21',
      sanctionedLoadKw: '7.5',
      seen: { submittedAt: again },
    });
  });

  it('sent again without a load, they can only be recorded as sent back', async () => {
    next = null;
    await mount(<Page />);
    await type(answer.load, '5');
    await click(button(answer.saveApproved));
    await settled();
    expect(document.body.textContent).toContain(answer.loadless);
    expect(button(answer.saveReturned)).toBeDefined();
  });
});

describe('an answer is of the sending its form was opened on', () => {
  const { answer } = en.projects;
  const changed = en.common.changed;
  const refused = (submittedAt: string) => ({
    ok: false,
    error: 'changed_since_read',
    asRead: {
      changed: ['submittedAt'],
      by: { kind: 'person', name: 'Ravi' },
      at: submittedAt,
      now: { submittedAt },
    },
  });
  const page = (submittedAt: string) => (
    <AnswerForm
      project={project}
      gate={{ id: id(2), gate: 'portal_registration', submittedAt }}
      own={false}
      load="5.00"
      papers={{ missing: '', href: '/projects' }}
      sent=""
      today={TODAY}
      back={back}
    />
  );
  const later = '2026-12-23T09:30:00.000Z';
  const told = () => document.activeElement?.textContent ?? '';
  const giveBack = async (reason: string) => {
    await choose(answer.returned);
    const box = document.querySelector('textarea');
    if (box === null) throw new Error('no box for what they said');
    await typeIn(box, reason);
  };
  beforeEach(() => {
    for (const action of [actions.approveSubsidyGate, actions.rejectSubsidyGate]) {
      action.mockReset().mockResolvedValue({ ok: true, data: {} });
    }
    refresh.mockReset();
  });

  it('though the page has been read again under it, before anything was pressed', async () => {
    await mount(page(SENT_AT));
    await drawAgain(page(later));
    await click(button(answer.saveApproved));
    await settled();
    expect(sent(actions.approveSubsidyGate)).toMatchObject({ seen: { submittedAt: SENT_AT } });
  });

  it('a return too: it is told of the new papers, keeps the reason, and passes next', async () => {
    actions.rejectSubsidyGate.mockResolvedValueOnce(refused(later));
    await mount(page(SENT_AT));
    await giveBack('The bill is of another meter');
    await click(button(answer.saveReturned));
    await settled();
    expect(sent(actions.rejectSubsidyGate)).toMatchObject({ seen: { submittedAt: SENT_AT } });
    expect(told()).toContain(changed.heading);
    expect(told()).toContain('Ravi');
    expect(told()).toContain(`${answer.papersSent}${changed.was}20-12-2026 10:30`);
    expect(refresh).toHaveBeenCalledOnce();
    await drawAgain(page(later));
    await click(button(answer.saveReturned));
    await settled();
    expect(sent(actions.rejectSubsidyGate)).toMatchObject({
      reason: 'The bill is of another meter',
      seen: { submittedAt: later },
    });
  });

  it('whoever was told of them with one answer may give the other, and is not told twice', async () => {
    actions.approveSubsidyGate.mockResolvedValueOnce(refused(later));
    await mount(page(SENT_AT));
    await click(button(answer.saveApproved));
    await settled();
    await giveBack('The new bill is no better');
    expect(document.body.textContent).toContain(changed.heading);
    await click(button(answer.saveReturned));
    await settled();
    expect(sent(actions.rejectSubsidyGate)).toMatchObject({ seen: { submittedAt: later } });
  });

  it('says another failure under the answer it was for, and no other', async () => {
    actions.approveSubsidyGate.mockResolvedValueOnce({ ok: false, error: 'documents_missing' });
    await mount(page(SENT_AT));
    await click(button(answer.saveApproved));
    await settled();
    expect(document.body.textContent).toContain(en.errors.documents_missing);
    await choose(answer.returned);
    expect(document.body.textContent).not.toContain(en.errors.documents_missing);
  });

  it('says "Sent again" where both sendings were in one minute', async () => {
    actions.approveSubsidyGate.mockResolvedValueOnce(refused('2026-12-20T05:00:40.000Z'));
    await mount(page(SENT_AT));
    await click(button(answer.saveApproved));
    await settled();
    expect(told()).toContain(
      `${answer.papersSent}${changed.was}20-12-2026 10:30${changed.now}${answer.sentAgain}`,
    );
  });
});

describe('the load the feasibility’s papers are sent with', () => {
  const { send, answer } = en.projects;
  const gate = {
    id: id(2),
    gate: 'feasibility',
    state: 'pending',
    rejectionReason: null,
    submittedAt: null,
  } as const;

  it('is asked for before they are sent', async () => {
    await mount(
      <SendForm
        project={project}
        gate={gate}
        papers={{ list: [], href: '/projects' }}
        enterLoad={'/projects/1/details'}
        connection=""
        subtitle=""
        today={TODAY}
        back={back}
      />,
    );
    expect(document.body.textContent).toContain(send.loadMissing);
    expect(document.querySelector('a[href="/projects/1/details"]')?.textContent).toBe(
      send.enterLoad,
    );
    await click(button(send.save));
    await settled();
    expect(actions.submitSubsidyGate).not.toHaveBeenCalled();
  });

  it('without one, the answer can only be that they came back, and the page says why', async () => {
    await mount(
      <AnswerForm
        project={project}
        gate={gate}
        own={false}
        load={null}
        papers={{ missing: '', href: '/projects' }}
        sent=""
        today={TODAY}
        back={back}
      />,
    );
    expect(document.body.textContent).toContain(answer.loadless);
    expect(document.body.textContent).toContain(answer.approvedLoadless);
    const [approved, returned] = document.querySelectorAll<HTMLInputElement>('input[type="radio"]');
    expect([approved?.disabled, approved?.checked]).toEqual([true, false]);
    expect([returned?.disabled, returned?.checked]).toEqual([false, true]);
  });
});
