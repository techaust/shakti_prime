// @vitest-environment jsdom
import type { ProjectStaffDto, SubsidyFlowDto } from '@shakti/contracts';
import type { Route } from 'next';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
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
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/projects',
}));

const id = (n: number) => `01990000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const project = { entityId: 1, id: id(1) };
const back = { href: '/projects' as Route, label: 'Suresh Jat, Chomu' };
const TODAY = '2026-12-24';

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
        gate={{ id: id(2), gate: 'portal_registration' }}
        own={own}
        load={null}
        papers={{ missing: '', href: '/projects' as Route }}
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
        papers={{ list: [], href: '/projects' as Route }}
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
    const flow = {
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
    await mount(<DetailsForm project={project} flow={flow} back={back} />);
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
    const staff: ProjectStaffDto = {
      people: [{ id: id(8), name: 'Asha', roleKey: 'field_engineer', projects: 0, away: null }],
      more: false,
      visitDay: null,
    };
    await mount(
      <PeopleForm
        project={{ ...project, ownerId: id(9), assigneeIds: [id(8)] }}
        staff={staff}
        chosen={[]}
        roles={{ field_engineer: 'Field Engineer' }}
        name="Suresh Jat, Chomu"
        back={back}
      />,
    );
    expect(shows(words.people.manager)).toBe(words.people.someone);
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
