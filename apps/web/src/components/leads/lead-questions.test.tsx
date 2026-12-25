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
vi.mock('../../actions/crm', () => ({ createTask }));
vi.mock('../../actions/leads-page', () => ({ listLeadPeople: vi.fn() }));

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
