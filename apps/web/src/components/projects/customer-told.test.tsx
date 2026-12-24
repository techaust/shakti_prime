// @vitest-environment jsdom
import type { BoardSlotDto, VisitCancelAnswer, VisitsToComeDto } from '@shakti/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { acted, button, click, heldAction, mount, settled, unmount } from '../../testing/mount';
import { SlotDialog } from '../schedule/slot-dialog';
import { ProjectActions } from './project-actions';

// Whether the customer of a cancelled visit is told on WhatsApp, in the questions that cancel one:
// Cancel visit on the board and the end of a project (docs/runs/phase7/fu-visit-cancelled.md). The
// answer is the server's; no question waits for it.

type Check = ActionResult<{ answer: VisitCancelAnswer }>;
const actions = vi.hoisted(() => ({
  cancelSlot: vi.fn(),
  checkScheduleVisit: vi.fn(),
  confirmSlot: vi.fn(),
  doneSlot: vi.fn(),
  visitCancelCheck: vi.fn(),
  visitContact: vi.fn(),
  visitsToCome: vi.fn(),
}));
const projects = vi.hoisted(() => ({
  assignProject: vi.fn(),
  cancelProject: vi.fn(),
  completeProject: vi.fn(),
  holdProject: vi.fn(),
  listProjectPeople: vi.fn(),
  resumeProject: vi.fn(),
}));
vi.mock('../../actions/schedule', () => actions);
vi.mock('../../actions/projects', () => projects);
vi.mock('../files/paper-gaps', () => ({ PaperGaps: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const words = en.projects.customerTold;
const NOW = '2026-12-01T05:00:00.000Z';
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
const dialog = (): ParentNode => document.querySelector('[role="dialog"]') ?? document;
const text = () => document.querySelector('[role="dialog"]')?.textContent ?? '';
const says = () => Object.values(words).filter((sentence) => text().includes(sentence));
/** Types a reason, as a person does, and presses the question's button. */
async function answerWith(reason: string, submit: string): Promise<void> {
  const box = document.querySelector('textarea');
  if (box === null) throw new Error('no reason to give');
  await acted(() => {
    box.value = reason;
  });
  await click(button(submit, dialog()));
}

let check: ReturnType<typeof heldAction<Check>>;
beforeEach(() => {
  check = heldAction<Check>();
  actions.visitCancelCheck.mockImplementation(check.action);
  actions.visitContact.mockResolvedValue({ ok: true, data: null });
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

describe('Cancel visit on the board', () => {
  async function ask(over: Partial<BoardSlotDto> = {}): Promise<void> {
    await mount(
      <SlotDialog
        slot={{ ...slot, ...over }}
        entityId={1}
        assigneeName="Engineer"
        now={NOW}
        nameOf={() => 'Engineer'}
        onMove={() => undefined}
        onClose={() => undefined}
        onDone={() => undefined}
      />,
    );
    await click(button('Cancel visit'));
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

  describe('beside the number the customer is called on', () => {
    const PHONE = '+91 90000 00077';
    const once = `${PHONE} (asked not to be called; you may call once, about this visit only)`;
    const never = `${PHONE} (asked not to be called)`;
    const reached = (mayCall: boolean) =>
      actions.visitContact.mockResolvedValue({
        ok: true,
        data: { phone: { e164: '+919000000077', mayCall } },
      });

    it('says that the call is about this visit only, for a customer who asked not to be called', async () => {
      reached(false);
      await ask();
      await settled();
      expect(text()).toContain(never);
      await check.answer(0, { ok: true, data: { answer: 'opted_out' } });
      expect(text()).toContain(once);
      expect(document.querySelector('a[href^="tel:"]')).toBeNull();
      // Leaving the question leaves the exception too.
      await click(button('Back'));
      expect(text()).toContain(never);
    });

    it.each(['queued', 'time_taken'] as const)(
      'says nothing of it when there is nobody to call: %s',
      async (answer) => {
        reached(false);
        await ask();
        await check.answer(0, { ok: true, data: { answer } });
        expect(text()).toContain(never);
      },
    );

    it('says so when only some of those who were told can be told on WhatsApp', async () => {
      reached(false);
      await ask();
      await check.answer(0, { ok: true, data: { answer: 'queued_in_part' } });
      expect(text()).toContain(once);
    });

    it('says nothing of it when WhatsApp could not be asked', async () => {
      reached(false);
      await ask();
      await check.answer(0, { ok: false, error: 'internal' });
      expect(text()).toContain(never);
    });

    it('says nothing of it for a customer who may be called', async () => {
      reached(true);
      await ask();
      await check.answer(0, { ok: true, data: { answer: 'opted_out' } });
      expect(document.querySelector('a[href="tel:+919000000077"]')?.textContent).toBe(PHONE);
      expect(text()).not.toContain('about this visit only');
    });
  });

  it('is answered while the customer is being read', async () => {
    await ask();
    await answerWith('The customer is away', 'Cancel visit');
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
    await answerWith('The customer is away', 'Cancel visit');
    expect(actions.cancelSlot).toHaveBeenCalledOnce();
  });

  it('says nothing of a visit no customer was told of, or whose time has come', async () => {
    await ask({ state: 'proposed' });
    expect(says()).toEqual([]);
    await unmount();
    await ask({ startsAt: '2026-12-01T04:00:00.000Z' });
    expect(says()).toEqual([]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });
});

describe('the end of a project', () => {
  async function ask(
    press: 'Cancel project' | 'Complete project',
    seen: ActionResult<VisitsToComeDto>,
  ): Promise<void> {
    actions.visitsToCome.mockResolvedValue(seen);
    await mount(
      <ProjectActions
        project={{
          entityId: 1,
          id: PROJECT,
          projectNo: 'PRJ/0001',
          state: 'active',
          flow: 'standard',
          ownerId: null,
          assigneeIds: [],
          stepsDone: true,
        }}
      />,
    );
    await click(button(press));
    await settled();
  }

  it.each(['Cancel project', 'Complete project'] as const)(
    '%s says it of the confirmed visits, and is not held up by it',
    async (press) => {
      await ask(press, { ok: true, data: { toCome: 2, told: 1 } });
      expect(says()).toEqual([words.reading]);
      const command = press === 'Cancel project' ? 'cancelProject' : 'completeProject';
      projects[command].mockResolvedValue({ ok: false, error: 'internal' });
      if (press === 'Cancel project') {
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
    await ask('Cancel project', { ok: true, data: { toCome: 1, told: 1 } });
    projects.cancelProject.mockResolvedValue({ ok: false, error: 'project_visits_changed' });
    actions.visitsToCome.mockResolvedValue({ ok: true, data: { toCome: 2, told: 2 } });
    await answerWith('The customer moved away', 'Cancel project');
    await settled();
    expect(text()).toContain('The 2 visits still to come are cancelled.');
    expect(button('Cancel project', dialog()).getAttribute('aria-busy')).not.toBe('true');
    expect(says()).toEqual([words.reading]);
  });

  it('says nothing of the customer when no confirmed visit is to come', async () => {
    await ask('Cancel project', { ok: true, data: { toCome: 1, told: 0 } });
    expect(text()).toContain('nobody is told');
    expect(says()).toEqual([]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });

  it('says that it is not known when the visits could not be read', async () => {
    await ask('Cancel project', { ok: false, error: 'internal' });
    expect(says()).toEqual([words.unknown]);
    expect(actions.visitCancelCheck).not.toHaveBeenCalled();
  });
});
