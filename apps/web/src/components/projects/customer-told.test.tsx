// @vitest-environment jsdom
import type { BoardSlotDto, VisitCancelAnswer, VisitsToComeDto } from '@shakti/contracts';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { VisitMore } from '../schedule/visit-acts';
import type { PageMore } from '../shell/page-more';
import { ProjectMore } from './project-more';

// Whether the customer of a cancelled visit is told on WhatsApp, in the questions that cancel one:
// Cancel the visit on its page and the end of a project (docs/runs/phase7/fu-visit-cancelled.md).
// The answer is the server's; no question waits for it.

type Check = ActionResult<{ answer: VisitCancelAnswer }>;
const actions = vi.hoisted(() => ({
  cancelSlot: vi.fn(),
  confirmSlot: vi.fn(),
  doneSlot: vi.fn(),
  visitCancelCheck: vi.fn(),
  moveSlot: vi.fn(),
  visitsToCome: vi.fn(),
}));
const projects = vi.hoisted(() => ({
  cancelProject: vi.fn(),
  completeProject: vi.fn(),
  holdProject: vi.fn(),
  resumeProject: vi.fn(),
}));
vi.mock('../../actions/schedule', () => actions);
vi.mock('../../actions/projects', () => projects);
vi.mock('../../actions/subsidy', () => ({
  cancelSubsidy: vi.fn(),
  completeSubsidyInstallation: vi.fn(),
  completeSubsidySurvey: vi.fn(),
  creditSubsidy: vi.fn(),
  deliverSubsidyMaterial: vi.fn(),
  enhanceSubsidyLoad: vi.fn(),
  openSubsidy: vi.fn(),
  sanctionSubsidyLoad: vi.fn(),
  signSubsidyAgreement: vi.fn(),
  signoffSubsidyQc: vi.fn(),
}));
// The menu itself is the shell's: its lines stand here as buttons.
vi.mock('../shell/page-more', () => ({
  PageMore: ({ items }: ComponentProps<typeof PageMore>) =>
    items.map((item) => (
      <button key={item.id} type="button" onClick={item.onSelect}>
        {item.label}
      </button>
    )),
}));
vi.mock('../files/paper-gaps', () => ({ PaperGaps: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const words = en.projects.customerTold;
const PROJECT = '01990000-0000-7000-8000-00000000cd01';
const slot: BoardSlotDto = {
  id: '01990000-0000-7000-8000-00000000cd02',
  projectId: PROJECT,
  milestoneId: '01990000-0000-7000-8000-00000000cd03',
  subsidyStage: null,
  projectNo: 'PRJ/0001',
  stepKey: 'survey',
  stepTitle: null,
  customerName: 'Customer',
  village: 'Village',
  engineerId: '01990000-0000-7000-8000-00000000cd04',
  crewId: null,
  startsAt: '2099-12-02T05:00:00.000Z',
  endsAt: '2099-12-02T06:00:00.000Z',
  state: 'confirmed',
  travelMin: null,
  overrideReason: null,
  conflicts: [],
  lat: null,
  lng: null,
  byAssistant: false,
  byOrchestrator: false,
};
const dialog = (): ParentNode => document.querySelector('[role="alertdialog"]') ?? document;
const text = () => document.querySelector('[role="alertdialog"]')?.textContent ?? '';
const says = () => Object.values(words).filter((sentence) => text().includes(sentence));
/** Types a reason, as a person does, and presses the question's button. */
async function answerWith(reason: string, submit: string): Promise<void> {
  const box = document.querySelector('textarea');
  if (box === null) throw new Error('no reason to give');
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, reason);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await click(button(submit, dialog()));
}

let check: ReturnType<typeof heldAction<Check>>;
beforeEach(() => {
  check = heldAction<Check>();
  actions.visitCancelCheck.mockImplementation(check.action);
  actions.cancelSlot.mockResolvedValue({ ok: false, error: 'internal' });
});
afterEach(async () => {
  await unmount();
  vi.clearAllMocks();
});

const ANSWERS: readonly [VisitCancelAnswer, string][] = [
  ['queued', words.queued],
  ['not_mapped', words.not_mapped],
  ['held', words.not_mapped],
  ['no_chat', words.no_chat],
  ['opted_out', words.opted_out],
  ['no_consent', words.no_consent],
];

describe('Cancel the visit, on its page', () => {
  async function ask(over: Partial<BoardSlotDto> = {}): Promise<void> {
    await mount(
      <VisitMore entityId={1} visit={{ ...slot, ...over }} who="Engineer" move={false} cancel />,
    );
    await click(button('Cancel the visit'));
    await settled();
  }

  it.each(ANSWERS)('says what the queue would do: %s', async (answer, sentence) => {
    await ask();
    expect(says()).toEqual([words.reading]);
    await check.answer(0, { ok: true, data: { answer } });
    expect(says()).toEqual([sentence]);
    expect(actions.visitCancelCheck).toHaveBeenCalledExactlyOnceWith({
      entityId: 1,
      projectId: PROJECT,
    });
    expect(document.querySelector('[role="status"]')?.textContent).toBe(sentence);
  });

  it('is answered while the customer is being read', async () => {
    await ask();
    await answerWith('The customer is away', 'Cancel the visit');
    expect(actions.cancelSlot.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      slotId: slot.id,
      reason: 'The customer is away',
    });
  });

  it('is answered when the customer could not be read, and says what then happens', async () => {
    await ask();
    await check.answer(0, { ok: false, error: 'internal' });
    expect(says()).toEqual([words.unknown]);
    await answerWith('The customer is away', 'Cancel the visit');
    expect(actions.cancelSlot).toHaveBeenCalledOnce();
  });

  it('says nothing of a visit no customer was told of, or whose time has come', async () => {
    await ask({ state: 'proposed' });
    expect(says()).toEqual([]);
    await unmount();
    await ask({ startsAt: '2026-12-01T04:00:00.000Z' });
    expect(says()).toEqual([]);
    expect(text()).toContain('The customer is not told by itself, so call them.');
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });
});

describe('the end of a project', () => {
  const FINISH = en.projects.moves.finish.confirm;
  const CANCEL = en.projects.dialogs.cancelSubmit;
  async function ask(
    press: typeof FINISH | typeof CANCEL,
    seen: ActionResult<VisitsToComeDto>,
  ): Promise<void> {
    actions.visitsToCome.mockResolvedValue(seen);
    await mount(
      <ProjectMore
        project={{ entityId: 1, id: PROJECT, name: 'Customer, Village' }}
        offers={{
          people: undefined,
          order: undefined,
          hold: false,
          finish: true,
          cancel: 'project',
        }}
      />,
    );
    await click(
      button(press === CANCEL ? en.projects.actions.cancel : en.projects.waiting.button.finish),
    );
    await settled();
  }

  it.each([CANCEL, FINISH])(
    '%s says it of the confirmed visits, and is not held up by it',
    async (press) => {
      await ask(press, { ok: true, data: { toCome: 2, told: 1 } });
      expect(says()).toEqual([words.reading]);
      const command = press === CANCEL ? 'cancelProject' : 'completeProject';
      projects[command].mockResolvedValue({ ok: false, error: 'internal' });
      if (press === CANCEL) {
        await answerWith('The customer moved away', press);
      } else {
        await click(button(press, dialog()));
      }
      // The number the person was told goes with the answer, and nothing of the customer.
      expect(projects[command].mock.calls[0]?.[0]).toMatchObject({
        projectId: PROJECT,
        seenVisits: { toCome: 2, told: 1 },
      });
      await check.answer(0, { ok: true, data: { answer: 'opted_out' } });
      expect(says()).toEqual([words.opted_out]);
    },
  );

  it('counts the visits again after a refusal while the customer is still being read', async () => {
    await ask(CANCEL, { ok: true, data: { toCome: 1, told: 1 } });
    projects.cancelProject.mockResolvedValue({ ok: false, error: 'project_visits_changed' });
    actions.visitsToCome.mockResolvedValue({ ok: true, data: { toCome: 2, told: 2 } });
    await answerWith('The customer moved away', CANCEL);
    await settled();
    expect(text()).toContain('The 2 visits still to come are cancelled.');
    expect(button(CANCEL, dialog()).getAttribute('aria-busy')).not.toBe('true');
    expect(says()).toEqual([words.reading]);
  });

  it('says nothing of the customer when no confirmed visit is to come', async () => {
    await ask(CANCEL, { ok: true, data: { toCome: 1, told: 0 } });
    expect(text()).toContain('nobody is told');
    expect(says()).toEqual([]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });

  it('says that it is not known when the visits could not be read', async () => {
    await ask(CANCEL, { ok: false, error: 'internal' });
    expect(says()).toEqual([words.unknown]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });
});
