// @vitest-environment jsdom
import type {
  ChangedMeanwhile,
  DispositionDto,
  DocumentRequirementDto,
  IngestKeyDto,
  IngestSourcesDto,
} from '@shakti/contracts';
import type { SyntheticEvent } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionResult } from '../../actions/result';
import { askBeforeLeaving } from '../screens/unsaved';
import {
  acted,
  button,
  click,
  heldAction,
  mount,
  press,
  settled,
  unmount,
} from '../../testing/mount';

// The forms of the settings of the work with the server's answers held (the review of
// docs/runs/phase7/vs-settings-work.md): what a save sends, what a refusal says, and a website key
// whose answer is lost or which nobody has copied.

const router = { push: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/settings' }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('@shakti/ui', async (load) => ({
  ...(await load<object>()),
  toast: Object.assign(vi.fn(), toasts),
}));
const held = {
  outcomes: heldAction<ActionResult<unknown>>(),
  paper: heldAction<ActionResult<unknown>>(),
  makeKey: heldAction<ActionResult<unknown>>(),
  sources: heldAction<ActionResult<unknown>>(),
};
// jsdom lays nothing out, so it has nothing to observe or to scroll.
Element.prototype.scrollIntoView = () => undefined;
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe = () => undefined;
    disconnect = () => undefined;
  },
);
vi.mock('../../actions/crm-settings', () => ({
  setDispositions: (...sent: unknown[]) => held.outcomes.action(...sent),
}));
vi.mock('../../actions/documents', () => ({
  setDocumentRequirement: (...sent: unknown[]) => held.paper.action(...sent),
}));
vi.mock('../../actions/lead-sources', () => ({
  createIngestKey: (...sent: unknown[]) => held.makeKey.action(...sent),
  listIngestSources: (...sent: unknown[]) => held.sources.action(...sent),
  revokeIngestKey: vi.fn(),
}));

const { FormFailure } = await import('./form-failure');
const { NameBox } = await import('./name-box');
const { OutcomesForm } = await import('../pipelines/outcomes-form');
const { PaperMore } = await import('../documents/paper-more');
const { WebsiteKeys } = await import('../lead-sources/website-keys');
// What a page of keys fetches with its first key, here so that no test waits for it by chance.
await import('../lead-sources/key-guard');
await import('../screens/leave-question');

const text = () => document.body.textContent;
const id = (n: number) => `01990000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const changed = (over: Partial<ChangedMeanwhile>): ChangedMeanwhile => ({
  by: ['The other Executive'],
  self: false,
  things: [],
  ...over,
});

/** Types into a box as a person does. */
async function type(box: HTMLInputElement | null, value: string): Promise<void> {
  if (box === null) throw new Error('no box');
  await acted(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  for (const { action } of Object.values(held)) action.mockClear();
  vi.clearAllMocks();
});
afterEach(unmount);

describe('call results another person changed while the form was open', () => {
  const rows: DispositionDto[] = [
    { label: 'Interested', key: 1 },
    { label: 'Call later', key: 2 },
  ].map(({ label, key }) => ({
    id: id(key),
    entityId: null,
    segment: null,
    key,
    code: `code_${String(key)}`,
    label,
    nextAction: 'callback',
  }));
  const first = () => document.querySelector<HTMLInputElement>(`#outcome-${id(1)}-label`);

  it('sends the rows it was opened on, says who changed what, and keeps what was typed', async () => {
    const calls = held.outcomes.action.mock.calls.length;
    await mount(
      <OutcomesForm
        scope={{ entityId: null, segment: null }}
        whose="Every company."
        initial={rows}
        back="/settings/call-results"
      />,
    );
    await type(first(), 'Very interested');
    await click(button('Save call results'));
    const [input] = held.outcomes.action.mock.calls[calls] ?? [];
    expect(input).toMatchObject({ opened: [id(1), id(2)] });
    await held.outcomes.answer(0, {
      ok: false,
      error: 'dispositions_changed_meanwhile',
      changed: changed({
        by: ['The other Executive', 'The third Executive'],
        things: [
          { how: 'changed', name: 'Interested' },
          { how: 'added', name: 'Wrong number' },
          { how: 'order' },
        ],
      }),
    });
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'The other Executive and The third Executive changed this list of call results after you opened it on this page. Changed: Interested. Added: Wrong number. The order is different. Your own changes are still here and are not saved. Note them, refresh the page to see the new version, then make them again.',
    );
    expect(first()?.value).toBe('Very interested');
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('the sentence for a change nobody can be named for', () => {
  const said = async (over: Partial<ChangedMeanwhile>) => {
    await mount(
      <FormFailure
        failure={{ error: 'checklist_changed', changed: changed(over), attempt: 1 }}
        setting="checklist"
      />,
    );
    const words = document.querySelector('[role="alert"]')?.textContent;
    await unmount();
    return words;
  };
  const next =
    'Your own changes are still here and are not saved. Note them, refresh the page to see the new version, then make them again.';

  it('reads as a sentence with no name, with no detail, and with the person’s own change', async () => {
    expect(await said({ by: [], things: [{ how: 'removed', name: 'Earth wire' }] })).toBe(
      `Someone else changed this checklist after you opened it on this page. Removed: Earth wire. ${next}`,
    );
    expect(await said({ by: [] })).toBe(
      `Someone else changed this checklist after you opened it on this page. ${next}`,
    );
    expect(await said({ by: [], self: true })).toBe(
      `You changed this checklist after you opened it on this page. ${next}`,
    );
    expect(await said({ self: true })).toBe(
      `The other Executive and you changed this checklist after you opened it on this page. ${next}`,
    );
  });

  it('counts the names past the sixth', async () => {
    const things = Array.from({ length: 9 }, (_, i) => ({
      how: 'added' as const,
      name: `Item ${String(i + 1)}`,
    }));
    expect(await said({ things })).toContain(
      'Added: Item 1, Item 2, Item 3, Item 4, Item 5, Item 6 and 3 more.',
    );
  });
});

describe('the box of a name that can be read whole', () => {
  it('takes Enter as Save and a line break as a space', async () => {
    const names: string[] = [];
    const submitted = vi.fn((event: SyntheticEvent) => {
      event.preventDefault();
    });
    await mount(
      <form onSubmit={submitted}>
        <NameBox value="Material dispatched" maxLength={80} onName={(name) => names.push(name)} />
      </form>,
    );
    const box = document.querySelector('textarea');
    if (box === null) throw new Error('no box');
    box.focus();
    await press('Enter');
    expect(submitted).toHaveBeenCalledTimes(1);
    await acted(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(
        box,
        'Pump\r\n and panel\nsent',
      );
      box.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(names).toEqual(['Pump and panel sent']);
  });
});

describe('a paper moved', () => {
  const paper = (
    requirementKey: DocumentRequirementDto['requirementKey'],
    position: number,
  ): DocumentRequirementDto => ({
    id: id(position),
    entityId: 1,
    flow: 'standard',
    stepKey: 'survey',
    requirementKey,
    mandatory: true,
    acceptedKinds: ['agreement'],
    position,
    active: true,
  });

  it('sends the order alone, never a rule, and says who changed it when it is refused', async () => {
    await mount(
      <PaperMore
        papers={[paper('electricity_bill', 1), paper('property_papers', 2)]}
        index={1}
        name="Property papers"
        editHref="/settings/document-requirements/edit"
      />,
    );
    await acted(() => {
      const more = document.querySelector('button');
      more?.focus();
      more?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    await settled();
    const up = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === 'Move up',
    );
    if (up === undefined) throw new Error('no Move up');
    await click(up);
    expect(held.paper.action.mock.calls[0]?.[0]).toEqual({
      mode: 'move',
      entityId: 1,
      flow: 'standard',
      stepKey: 'survey',
      requirementKey: 'property_papers',
      opened: ['electricity_bill', 'property_papers'],
      by: 'up',
    });
    await held.paper.answer(0, {
      ok: false,
      error: 'document_requirements_changed',
      changed: changed({ things: [{ how: 'order' }] }),
    });
    await settled();
    expect(toasts.error).toHaveBeenCalledWith(
      'The other Executive changed the order of these papers after you opened this page, so nothing was moved. The order is different. The page now shows the new order. Move the paper again if it still needs it.',
    );
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('a website key', () => {
  const key = (n: number, label: string): IngestKeyDto => ({
    id: id(n),
    entityId: 1,
    label,
    keyHint: `aB${String(n).padStart(2, '0')}`,
    sourceId: null,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: '2030-03-05T04:30:00.000Z',
  });
  const list = (...keys: IngestKeyDto[]): { ok: true; data: IngestSourcesDto } => ({
    ok: true,
    data: { sources: [], keys },
  });
  const make = async (label: string) => {
    await type(document.querySelector<HTMLInputElement>('input[name="label"]'), label);
    await click(button('Make a key'));
  };
  const rowOf = (label: string) =>
    [...document.querySelectorAll('li')].find((li) => li.textContent.includes(label))?.textContent;
  const sent = () => held.makeKey.action.mock.calls;

  it('whose answer is lost is named in the list, and the next press is one of its own', async () => {
    held.makeKey = heldAction();
    held.sources = heldAction();
    await mount(<WebsiteKeys entityId={1} siteId={null} keys={[key(1, 'Old form')]} />);
    await make('Dealer form');
    await held.makeKey.answer(0, { ok: false, error: 'connection_lost' });
    await settled();
    await held.sources.answer(0, list(key(1, 'Old form'), key(2, 'Dealer form')));
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'The answer did not arrive, so a key may have been made that nobody has. If it is in the list, turn it off and make another.',
    );
    expect(rowOf('Dealer form')).toContain('Made on 05-03-2030 10:00, never copied.');
    expect(rowOf('Dealer form')).toContain('Turn off');
    expect(rowOf('Old form')).toContain('Made on 05-03-2030 10:00, not used yet.');

    await click(button('Make a key'));
    expect(sent()).toHaveLength(2);
    expect(sent()[1]?.[0]).toEqual({ entityId: 1, label: 'Dealer form', sourceId: null });
    expect(sent()[1]?.[1]).not.toBe(sent()[0]?.[1]);
    await held.makeKey.answer(1, {
      ok: true,
      data: { key: key(3, 'Dealer form'), secret: 'shown-once' },
    });
    await settled();
    expect(text()).toContain('shown-once');
  });

  it('that was not copied is asked about before the page is left, until it is said to be', async () => {
    held.makeKey = heldAction();
    await mount(<WebsiteKeys entityId={1} siteId={null} keys={[]} />);
    await make('Dealer form');
    await held.makeKey.answer(0, {
      ok: true,
      data: { key: key(3, 'Dealer form'), secret: 'shown-once' },
    });
    await settled();
    const leave = vi.fn();
    await acted(() => {
      askBeforeLeaving(leave);
    });
    await settled();
    expect(leave).not.toHaveBeenCalled();
    expect(text()).toContain('Leave without copying the key?');
    await click(button('Keep editing'));
    expect(text()).toContain('shown-once');

    await click(button('I have copied it'));
    expect(text()).not.toContain('shown-once');
    await acted(() => {
      askBeforeLeaving(leave);
    });
    expect(leave).toHaveBeenCalledTimes(1);
  });

  /** Holds back the code that guards the page, as a slow line does, until it is let through. */
  const slowLine = () => {
    let end: (arrived: boolean) => void = () => undefined;
    const line = new Promise<boolean>((resolve) => {
      end = resolve;
    });
    vi.doMock('../lead-sources/key-guard', async (load) => {
      if (!(await line)) throw new TypeError('the line is gone');
      return load<object>();
    });
    return async (arrived: boolean) => {
      await acted(() => {
        end(arrived);
      });
      await settled();
    };
  };

  it('is not made before the page can hold it, however slow the line, and is held at once', async () => {
    held.makeKey = heldAction();
    const arrives = slowLine();
    await mount(<WebsiteKeys entityId={1} siteId={null} keys={[]} />);
    await make('Dealer form');
    await settled();
    // Nothing can be lost yet: no key was asked for, and the button says that it is on its way.
    expect(sent()).toHaveLength(0);
    expect(button('Make a key').getAttribute('aria-busy')).toBe('true');
    await arrives(true);
    expect(sent()).toHaveLength(1);
    // Left in the very moment the key is shown, and by closing the tab.
    const leave = vi.fn();
    await held.makeKey.answer(0, {
      ok: true,
      data: { key: key(3, 'Dealer form'), secret: 'shown-once' },
    });
    await acted(() => {
      askBeforeLeaving(leave);
    });
    expect(leave).not.toHaveBeenCalled();
    expect(text()).toContain('Leave without copying the key?');
    expect(text()).toContain('shown-once');
    const closing = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(closing);
    expect(closing.defaultPrevented).toBe(true);
  });

  it('is not made on a line that is gone, which is said, and the next press makes it', async () => {
    held.makeKey = heldAction();
    const arrives = slowLine();
    await mount(<WebsiteKeys entityId={1} siteId={null} keys={[]} />);
    await make('Dealer form');
    await arrives(false);
    expect(sent()).toHaveLength(0);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      'No key was made. Check your internet connection and try again.',
    );
    await slowLine()(true);
    await click(button('Make a key'));
    await settled();
    expect(sent()).toHaveLength(1);
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });

  it('is not made for a page that was left before it could be held', async () => {
    held.makeKey = heldAction();
    const arrives = slowLine();
    await mount(<WebsiteKeys entityId={1} siteId={null} keys={[]} />);
    await make('Dealer form');
    await unmount();
    await arrives(true);
    expect(sent()).toHaveLength(0);
  });
});
