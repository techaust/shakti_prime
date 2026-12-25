// @vitest-environment jsdom
import type { BoardSlotDto, VisitCancelAnswer, VisitsToComeDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press as pressKey,
  settled,
  unmount,
} from '../../testing/mount';
import { VisitMore } from '../schedule/visit-acts';
import { ProjectMore } from './project-more';

// Whether the customer of a cancelled visit is told on WhatsApp, in the questions that cancel one:
// Cancel visit on the board and the end of a project (docs/runs/phase7/fu-visit-cancelled.md). The
// answer is the server's; no question waits for it.

type Check = ActionResult<{ answer: VisitCancelAnswer }>;
const actions = vi.hoisted(() => ({
  cancelSlot: vi.fn(),
  moveSlot: vi.fn(),
  confirmSlot: vi.fn(),
  doneSlot: vi.fn(),
  visitCancelCheck: vi.fn(),
  visitsToCome: vi.fn(),
}));
const projects = vi.hoisted(() => ({
  cancelProject: vi.fn(),
  completeMilestone: vi.fn(),
  completeProject: vi.fn(),
  holdProject: vi.fn(),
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
  startsAt: '2026-12-02T05:00:00.000Z',
  endsAt: '2026-12-02T06:00:00.000Z',
  state: 'confirmed',
  travelMin: null,
  overrideReason: null,
  conflicts: [],
  lat: null,
  lng: null,
  byAssistant: false,
  byOrchestrator: false,
};
const DIALOG = '[role="dialog"], [role="alertdialog"]';
const dialog = (): ParentNode => document.querySelector(DIALOG) ?? document;
const text = () => document.querySelector(DIALOG)?.textContent ?? '';
const says = () => Object.values(words).filter((sentence) => text().includes(sentence));
/** Types a reason, as a person does, and presses the question's button. */
async function answerWith(reason: string, submit: string): Promise<void> {
  const box = document.querySelector('textarea');
  if (box === null) throw new Error('no reason to give');
  await acted(() => {
    // The browser's own setter, so that a box React holds hears of it as of a key pressed.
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
  ['queued_in_part', words.queued_in_part],
  ['time_taken', words.time_taken],
  ['not_due', words.not_due],
  ['not_mapped', words.not_mapped],
  ['held', words.not_mapped],
  ['no_chat', words.no_chat],
  ['opted_out', words.opted_out],
  ['no_consent', words.no_consent],
];

/** Opens the page's menu by the keyboard, since jsdom has no pointer to press with, and takes a line. */
async function choose(line: string): Promise<void> {
  const menu = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]');
  menu?.focus();
  await pressKey('Enter');
  await settled();
  const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
    (found) => found.textContent === line,
  );
  if (item === undefined) throw new Error(`no ${line}`);
  await click(item);
  await settled();
}

describe('Cancel the visit, on its page', () => {
  async function ask(over: Partial<BoardSlotDto> = {}, notToCall?: string): Promise<void> {
    await mount(
      <VisitMore
        entityId={1}
        visit={{ ...slot, ...over }}
        who="Engineer"
        move={false}
        cancel
        notToCall={notToCall}
      />,
    );
    await choose('Cancel the visit');
  }

  it.each(ANSWERS)('says what the queue would do: %s', async (answer, sentence) => {
    await ask();
    expect(says()).toEqual([words.reading]);
    await check.answer(0, { ok: true, data: { answer } });
    expect(says()).toEqual([sentence]);
    expect(actions.visitCancelCheck).toHaveBeenCalledExactlyOnceWith({
      entityId: 1,
      projectId: PROJECT,
      slotId: slot.id,
    });
    expect(document.querySelector('[role="status"]')?.textContent).toBe(sentence);
  });

  describe('for a customer who asked not to be called', () => {
    const PHONE = '+919000000077';
    const once =
      '+91 90000 00077 asked not to be called. You may call once, about this visit only.';

    it('says that they may be called once, about this visit only, when WhatsApp does not tell them', async () => {
      await ask({}, PHONE);
      expect(text()).not.toContain(once);
      await check.answer(0, { ok: true, data: { answer: 'opted_out' } });
      expect(text()).toContain(once);
      expect(document.querySelector('a[href^="tel:"]')).toBeNull();
    });

    it.each(['queued', 'time_taken'] as const)(
      'says nothing of it when there is nobody to call: %s',
      async (answer) => {
        await ask({}, PHONE);
        await check.answer(0, { ok: true, data: { answer } });
        expect(text()).not.toContain('asked not to be called');
      },
    );

    it('says so when only some of those who were told can be told on WhatsApp', async () => {
      await ask({}, PHONE);
      await check.answer(0, { ok: true, data: { answer: 'queued_in_part' } });
      expect(text()).toContain(once);
    });

    it('says nothing of it when WhatsApp could not be asked', async () => {
      await ask({}, PHONE);
      await check.answer(0, { ok: false, error: 'internal' });
      expect(text()).not.toContain('asked not to be called');
    });

    it('says nothing of it for a customer who may be called', async () => {
      await ask();
      await check.answer(0, { ok: true, data: { answer: 'no_chat' } });
      expect(says()).toEqual([words.no_chat]);
      expect(text()).not.toContain('about this visit only');
    });
  });

  it('is answered while the customer is being read', async () => {
    await ask();
    await answerWith('The customer is away', 'Cancel the visit');
    expect(actions.cancelSlot.mock.calls[0]?.[0]).toEqual({
      entityId: 1,
      slotId: slot.id,
      reason: 'The customer is away',
      // What the page showed, so a visit changed since is told before it is cancelled.
      seen: {
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        engineerId: slot.engineerId,
        crewId: slot.crewId,
        state: 'confirmed',
      },
    });
  });

  it('is answered when the customer could not be read, and says what then happens', async () => {
    await ask();
    await check.answer(0, { ok: false, error: 'internal' });
    expect(says()).toEqual([words.unknown]);
    await answerWith('The customer is away', 'Cancel the visit');
    expect(actions.cancelSlot).toHaveBeenCalledOnce();
  });

  it('says nothing of a visit nobody was told of', async () => {
    await ask({ state: 'proposed' });
    expect(says()).toEqual([]);
    expect(text()).toContain('Nobody was told of this time, so nobody is told now.');
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });

  it('asks it of a visit that has begun too, whose customer may wait for a later time', async () => {
    await ask({ startsAt: '2026-12-01T04:00:00.000Z' });
    await check.answer(0, { ok: true, data: { answer: 'not_due' } });
    expect(says()).toEqual([words.not_due]);
  });
});

describe('the end of a project', () => {
  async function ask(
    press: 'Cancel the project' | 'Complete the project',
    seen: ActionResult<VisitsToComeDto>,
  ): Promise<void> {
    actions.visitsToCome.mockResolvedValue(seen);
    await mount(
      <ProjectMore
        project={{ entityId: 1, id: PROJECT, name: 'Customer, Village' }}
        offers={{ hold: false, finish: true, cancel: 'project' }}
      />,
    );
    await choose(press);
    await settled();
  }

  it.each(['Cancel the project', 'Complete the project'] as const)(
    '%s says it of the confirmed visits, and is not held up by it',
    async (press) => {
      await ask(press, { ok: true, data: { toCome: 2, told: 1 } });
      expect(says()).toEqual([words.reading]);
      const command = press === 'Cancel the project' ? 'cancelProject' : 'completeProject';
      projects[command].mockResolvedValue({ ok: false, error: 'internal' });
      if (press === 'Cancel the project') {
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
    await ask('Cancel the project', { ok: true, data: { toCome: 1, told: 1 } });
    projects.cancelProject.mockResolvedValue({ ok: false, error: 'project_visits_changed' });
    actions.visitsToCome.mockResolvedValue({ ok: true, data: { toCome: 2, told: 2 } });
    await answerWith('The customer moved away', 'Cancel the project');
    await settled();
    expect(text()).toContain('The 2 visits still to come are cancelled.');
    expect(button('Cancel the project', dialog()).getAttribute('aria-busy')).not.toBe('true');
    expect(says()).toEqual([words.reading]);
  });

  it('says nothing of the customer when no confirmed visit is to come', async () => {
    await ask('Cancel the project', { ok: true, data: { toCome: 1, told: 0 } });
    expect(text()).toContain('nobody is told');
    expect(says()).toEqual([]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });

  it('says that it is not known when the visits could not be read', async () => {
    await ask('Cancel the project', { ok: false, error: 'internal' });
    expect(says()).toEqual([words.unknown]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });
});
