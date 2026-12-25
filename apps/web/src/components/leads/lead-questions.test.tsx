// @vitest-environment jsdom
import type { DropdownMenuParts } from '@shakti/ui';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { leadFixture } from './lead-fixture';
import { LeadMoreItems } from './lead-more-items';

const createTask = vi.hoisted(() =>
  vi.fn<(...sent: unknown[]) => Promise<unknown>>(() =>
    Promise.resolve({ ok: true, data: { dueAt: '2030-03-05T05:30:00.000Z' } }),
  ),
);
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const leads = vi.hoisted(() => ({
  move: vi.fn<(...sent: unknown[]) => Promise<unknown>>(),
  give: vi.fn<(...sent: unknown[]) => Promise<unknown>>(),
  people: vi.fn<(...sent: unknown[]) => Promise<unknown>>(),
}));
vi.mock('../../actions/crm', () => ({
  createTask,
  moveOpportunityStage: leads.move,
  assignOpportunity: leads.give,
}));
vi.mock('../../actions/leads-page', () => ({ listLeadPeople: leads.people }));

const { LeadQuestionDialog } = await import('./lead-questions');

const words = en.leadBoard.callBackDialog;
const owner = {
  id: '01990000-0000-7000-8000-00000000a001',
  name: 'Kavita Sharma',
  isReader: false,
};

/** Asks when to call back, on a lead of `owner`'s. */
async function ask(over: Parameters<typeof leadFixture>[0] = { owner }): Promise<void> {
  const lead = leadFixture(over);
  await mount(
    <LeadQuestionDialog
      question="callBack"
      lead={lead}
      stages={[]}
      returnFocusTo={() => []}
      onAnswered={() => undefined}
      onCancel={() => undefined}
    />,
  );
  // The question's own code comes when it is asked.
  await vi.waitFor(() => button(words.submit));
}
/** Types a day and a time, as `datetime-local` holds them. */
async function at(value: string): Promise<void> {
  const box = document.querySelector<HTMLInputElement>('input[type="datetime-local"]');
  await acted(() => {
    // Past React's own copy of the value, so it hears a change.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, value);
    box?.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const set = async () => {
  await click(button(words.submit));
  await settled();
};

afterEach(async () => {
  await unmount();
  createTask.mockClear();
  for (const action of Object.values(leads)) action.mockReset();
});

describe('a call back set on a lead', () => {
  it('goes to whoever looks after the lead, and says in whose calls it comes up', async () => {
    await ask();
    expect(document.body.textContent).toContain(words.intro.replace('{person}', owner.name));
    await at('2030-03-05T11:00');
    await set();
    expect(createTask.mock.calls[0]?.[0]).toMatchObject({
      kind: 'callback',
      dueAt: '2030-03-05T05:30:00.000Z',
      assigneeId: owner.id,
    });
  });

  it('says that it comes up in their own calls to whoever looks after the lead', async () => {
    await ask({ owner: { ...owner, isReader: true } });
    expect(document.body.textContent).toContain(words.introYours);
    expect(document.body.textContent).not.toContain(owner.name);
    await at('2030-03-05T11:00');
    await set();
    expect(createTask.mock.calls[0]?.[0]).toMatchObject({ assigneeId: owner.id });
  });

  it('is a task of the one who sets it while nobody has the lead', async () => {
    await ask({ owner: null });
    expect(document.body.textContent).toContain(words.introTask);
    await at('2030-03-05T11:00');
    await set();
    expect(createTask.mock.calls[0]?.[0]).not.toHaveProperty('assigneeId');
  });

  it.each(['2030-03-05T08:59', '2030-03-05T21:00', '2030-03-05T22:30'])(
    'is not taken outside the calling hours, at %s',
    async (time) => {
      await ask();
      await at(time);
      await set();
      expect(createTask).not.toHaveBeenCalled();
      expect(document.querySelector('[role="alert"]')?.textContent).toBe(words.outside);
      await at('2030-03-05T20:59');
      await set();
      expect(createTask).toHaveBeenCalledOnce();
    },
  );
});

/** A refusal of a press whose page is no longer true. */
const changedTo = (now: Record<string, unknown>) => ({
  ok: false,
  error: 'changed_since_read',
  asRead: {
    changed: Object.keys(now),
    now,
    by: { kind: 'person', name: 'Rekha Yadav' },
    at: '2030-03-05T09:00:00.000Z',
  },
});
const said = () => document.body.textContent;
const list = () => document.querySelector('select') ?? new HTMLSelectElement();
const choose = (value: string) =>
  acted(() => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(list(), value);
    list().dispatchEvent(new Event('change', { bubbles: true }));
  });

describe('a lead that a colleague moved or gave on while the question was open', () => {
  const lead = leadFixture({ owner });
  const answered = vi.fn();
  const put = (question: 'move' | 'give', over: Partial<typeof lead> = {}) =>
    mount(
      <LeadQuestionDialog
        question={question}
        lead={{ ...lead, ...over }}
        stages={lead.stages}
        returnFocusTo={() => []}
        onAnswered={answered}
        onCancel={() => undefined}
      />,
    );
  const [first, second, third] = lead.stages.map((stage) => stage.id);

  it('is moved from the stage that was read, or shows where it stands now', async () => {
    const words = en.leadBoard.moveDialog;
    await put('move');
    await vi.waitFor(() => button(words.submit));
    expect(list().value).toBe(third);
    leads.move.mockResolvedValueOnce(changedTo({ stageId: third }));
    await click(button(words.submit));
    await settled();
    expect(leads.move.mock.calls[0]?.[0]).toMatchObject({
      stageId: third,
      seen: { stageId: second },
    });
    for (const fact of ['Rekha Yadav', 'Qualified', 'Quoted', en.common.changed.heading]) {
      expect(said()).toContain(fact);
    }
    // It stands there by now, so nobody can choose it, and one more press moves nothing.
    expect([...list().options].map((option) => option.value)).not.toContain(third);
    await click(button(words.submit));
    await settled();
    expect(leads.move).toHaveBeenCalledOnce();
    expect(said()).toContain(words.chooseStage);

    leads.move.mockResolvedValueOnce({ ok: true, data: { id: lead.opportunityId } });
    await choose(first ?? '');
    await click(button(words.submit));
    await settled();
    expect(leads.move.mock.calls[1]?.[0]).toMatchObject({
      stageId: first,
      seen: { stageId: third },
    });
    expect(answered).toHaveBeenCalledOnce();
  });

  const words = en.leadBoard.assignDialog;
  const person = (n: number, name: string) => ({
    id: `01990000-0000-7000-8000-00000000a00${String(n)}`,
    teamId: null,
    name,
    presence: 'present',
    openLeads: 1,
    maxOpen: null,
  });
  const rekha = person(2, 'Rekha Yadav');
  const suresh = person(3, 'Suresh Jat');

  it('is given on from the person who was read, or names who has it now', async () => {
    leads.people.mockResolvedValue({ ok: true, data: [person(1, owner.name), rekha, suresh] });
    await put('give');
    await vi.waitFor(() => button(words.submit));
    await settled();
    leads.give.mockResolvedValueOnce(changedTo({ ownerId: rekha.id }));
    await choose(suresh.id);
    await click(button(words.submit));
    await settled();
    expect(leads.give.mock.calls[0]?.[0]).toMatchObject({
      ownerId: suresh.id,
      seen: { ownerId: owner.id },
    });
    for (const fact of [words.holder, owner.name, rekha.name]) expect(said()).toContain(fact);
    expect([...list().options].map((option) => option.value)).not.toContain(rekha.id);

    leads.give.mockResolvedValueOnce({ ok: true, data: { id: lead.opportunityId } });
    await click(button(words.submit));
    await settled();
    expect(leads.give.mock.calls[1]?.[0]).toMatchObject({
      ownerId: suresh.id,
      seen: { ownerId: rekha.id },
    });
  });

  it('asks for the page again where the one who has it now cannot be named', async () => {
    leads.people.mockResolvedValue({ ok: true, data: [suresh] });
    await put('give', { owner: null });
    await vi.waitFor(() => button(words.submit));
    await settled();
    leads.give.mockResolvedValue(changedTo({ ownerId: rekha.id }));
    await choose(suresh.id);
    await click(button(words.submit));
    await settled();
    expect(leads.give.mock.calls.at(-1)?.[0]).toMatchObject({ seen: { ownerId: null } });
    expect(said()).toContain(words.holder);
    expect(button(en.common.changed.openAgain)).toBeDefined();
  });
});

/** The parts of an open menu, drawn as a plain list. */
const MENU = {
  DropdownMenuItem: ({ children }: { children: ReactNode }) => <li>{children}</li>,
  DropdownMenuSeparator: () => null,
} as unknown as DropdownMenuParts;

describe('what More offers once the customer asked for no more calls', () => {
  /** The entries of More, on Calling or on a lead's page, by their words. */
  async function entries(consentWithdrawn: boolean, onCalling = true): Promise<string[]> {
    await mount(
      <LeadMoreItems
        menu={MENU}
        lead={leadFixture({
          consentWithdrawn,
          can: { log: true, write: true, assign: true, quote: false, message: false },
        })}
        calling={onCalling ? { onSkip: undefined } : undefined}
        askSummary={undefined}
        messages={undefined}
        ask={() => undefined}
      />,
    );
    return [...document.querySelectorAll('li')].map((entry) => entry.textContent);
  }
  const { later, lose, callBack } = en.leadPage.actions;

  it('is closing the lead, and no follow-up calls', async () => {
    const offered = await entries(true);
    expect(offered).toContain(lose);
    expect(offered).not.toContain(later);
  });

  it('is no call back on a lead’s page and in Converting', async () => {
    expect(await entries(false, false)).toEqual(expect.arrayContaining([callBack, later, lose]));
    await unmount();
    const offered = await entries(true, false);
    expect(offered).toContain(lose);
    expect(offered).not.toContain(callBack);
    expect(offered).not.toContain(later);
  });

  it('is following up later before that, as an outcome closes the lead', async () => {
    const offered = await entries(false);
    expect(offered).toContain(later);
    expect(offered).not.toContain(lose);
  });
});
