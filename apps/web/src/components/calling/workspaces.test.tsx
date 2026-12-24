// @vitest-environment jsdom
import type {
  CallLeadDto,
  CallQueueItemDto,
  ConvertingBoardDto,
  CopilotPanelDto,
  InboxItemDto,
  LeadSearchHitDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';

// The two calling workspaces in a page of their own (jsdom), with the server's answers held and
// given by hand: what a caller sees and sends when an answer is slow, refused or lost. The reads a
// test does not name answer at once, as React keeps every pending mark until the last answer is in.

/** One call of an action: its details, its key, and its answer, given by the test. */
interface Sent {
  input: Record<string, unknown>;
  key: unknown;
  /** Answers with the data. */
  ok: (data: unknown) => Promise<void>;
  /** Refuses with an error key. */
  refuse: (error: string) => Promise<void>;
  /** The answer never comes back. */
  lose: () => Promise<void>;
}

const { sent, atOnce, action } = vi.hoisted(() => {
  const all = new Map<string, Sent[]>();
  const ready = new Map<string, (input: Sent['input']) => unknown>();
  return {
    sent: all,
    /** What a read answers at once, by its action. */
    atOnce: ready,
    action: (name: string) => (input: unknown, key?: unknown) =>
      new Promise<ActionResult<unknown>>((resolve, reject) => {
        const list = all.get(name) ?? [];
        all.set(name, list);
        const settle = async (end: () => void) => {
          const { act: run } = await import('react');
          await run(async () => {
            end();
            for (let i = 0; i < 20; i += 1) await Promise.resolve();
          });
        };
        const given = ready.get(name);
        if (given !== undefined) resolve({ ok: true, data: given(input as Sent['input']) });
        list.push({
          input: input as Record<string, unknown>,
          key,
          ok: (data) =>
            settle(() => {
              resolve({ ok: true, data });
            }),
          refuse: (error) =>
            settle(() => {
              resolve({ ok: false, error } as ActionResult<unknown>);
            }),
          lose: () =>
            settle(() => {
              reject(new Error('the connection dropped'));
            }),
        });
      }),
  };
});

vi.mock('../../actions/calling', () => ({
  dialNumber: action('dialNumber'),
  listCallQueue: action('listCallQueue'),
  loadCallLead: action('loadCallLead'),
  logCall: action('logCall'),
  planCall: action('planCall'),
  searchCallLeads: action('searchCallLeads'),
}));
vi.mock('../../actions/converting', () => ({ loadConvertingBoard: action('loadBoard') }));
vi.mock('../../actions/dialling', () => ({
  dialCall: action('dialCall'),
  dialReadiness: action('dialReadiness'),
  providerCallStatus: action('providerCallStatus'),
}));
vi.mock('../../actions/copilot', () => ({
  loadCopilotPanel: action('loadCopilotPanel'),
  requestCopilotBrief: action('requestCopilotBrief'),
}));
vi.mock('../../actions/agents', () => ({
  approveSuggestion: action('approve'),
  dismissSuggestion: action('dismiss'),
  rejectSuggestion: action('reject'),
}));
vi.mock('../../screens/messaging/whatsapp-chats', () => ({ WhatsAppChats: () => null }));
vi.mock('../leads/qualification-card', () => ({ QualificationCard: () => null }));
vi.mock('../sizing/sizing-panel', () => ({ SizingPanel: () => null }));

const { CallingScreen } = await import('./calling-screen');
const { ConvertingScreen } = await import('../converting/converting-screen');
const { READY_RETRY_MS } = await import('./call-bar');

const NOW = '2030-03-05T10:00:00.000Z';
const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;
const NAMES = { a: 'Dhanna Ram Bairwa', b: 'Hari Singh Shekhawat', c: 'Bhanwari Devi Jat' };
type Who = keyof typeof NAMES;
const WHO: readonly Who[] = ['a', 'b', 'c'];
const leadId = (who: Who) => id(`c00${who}`);

function lead(who: Who): CallLeadDto {
  return {
    opportunityId: leadId(who),
    entityId: 1,
    accountId: id(`d00${who}`),
    state: 'open',
    customerName: NAMES[who],
    contactName: null,
    language: 'en',
    segment: 'residential_rooftop',
    pipelineName: 'Residential Rooftop',
    stageName: 'New',
    score: 40,
    village: null,
    district: null,
    phoneLast4: '0191',
    consentWithdrawn: false,
    canLog: true,
    exitChecks: [],
    dispositions: [
      {
        id: id('e003'),
        entityId: null,
        segment: null,
        key: 3,
        code: 'not_reachable',
        label: 'Not reachable',
        nextAction: 'retry',
      },
    ],
    attempts: 0,
    maxAttempts: 3,
    nextCall: null,
    recentActivity: [],
  };
}

// Named apart, since `errors-catalogue.test.ts` takes a `reason` written out for an error's.
const TO_CALL = 'to_call';
const queueItem = (who: Who): CallQueueItemDto => ({
  opportunityId: leadId(who),
  entityId: 1,
  accountId: id(`d00${who}`),
  customerName: NAMES[who],
  village: null,
  phoneLast4: '0191',
  segment: 'residential_rooftop',
  stageName: 'New',
  state: 'open',
  score: 40,
  createdAt: NOW,
  reason: TO_CALL,
  dueAt: null,
  attempts: 0,
  lastCallAt: null,
  consentWithdrawn: false,
});
const queue = { items: WHO.map(queueItem), nextCursor: null, asOf: NOW };

const board: ConvertingBoardDto = {
  asOf: NOW,
  truncated: false,
  leads: WHO.map((who) => ({
    opportunityId: leadId(who),
    entityId: 1,
    accountId: id(`d00${who}`),
    customerName: NAMES[who],
    village: null,
    segment: 'residential_rooftop',
    pipelineName: 'Residential Rooftop',
    stageId: id('f001'),
    stageKey: 'qualified',
    stageName: 'Qualified',
    stagePosition: 3,
    needsQuote: true,
    state: 'open',
    score: 40,
    stageSince: NOW,
    nextCall: null,
    sizing: 'none',
    size: null,
    quote: null,
    heldOrder: null,
  })),
  actions: [
    {
      opportunityId: leadId('b'),
      entityId: 1,
      customerName: NAMES.b,
      rule: 'callback_due',
      panel: 'calls',
      at: NOW,
    },
    {
      opportunityId: leadId('b'),
      entityId: 1,
      customerName: NAMES.b,
      rule: 'sizing_missing',
      panel: 'sizing',
      at: null,
    },
  ],
};

const suggestion = (who: Who, n: number): InboxItemDto => ({
  id: id(`${who}${String(n).padStart(3, '0')}`),
  entityId: 1,
  kind: 'agent_suggestion',
  agent: 'agent:copilot',
  actionType: 'crm.task.create',
  autonomy: 'needs_approval',
  subjectType: 'opportunity',
  subjectId: leadId(who),
  subjectName: null,
  accountId: null,
  assigneeId: null,
  refusalReason: null,
  visitEnded: false,
  project: null,
  summary: [],
  fields: [],
  segment: null,
  note: null,
  consentChannel: null,
  answers: null,
  createdAt: NOW,
});
const copilotPanel = (who: Who, ...numbers: number[]): CopilotPanelDto => ({
  entityId: 1,
  opportunityId: leadId(who),
  brief: null,
  summary: null,
  preselectDispositionId: null,
  nextBriefAt: null,
  suggestions: numbers.map((n) => suggestion(who, n)),
  suggestedFacts: {},
});

const READY = {
  available: true,
  switchedOff: false,
  dialPhoneSet: true,
  notice: { hinglish: 'Yeh call record ho sakti hai.', en: 'This call may be recorded.' },
};
const PLAN = {
  purpose: 'service',
  purposeReason: 'service_enquiry',
  callerId: '+911600000001',
  dndCheckedAt: null,
  allowed: true,
  refusals: [],
};
const SAVED = { nextCall: null, attemptsUsedUp: false, nextAction: 'retry' };

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  sent.clear();
  atOnce.clear();
  atOnce.set('planCall', () => PLAN);
  atOnce.set('listCallQueue', () => queue);
  atOnce.set('loadBoard', () => board);
  atOnce.set('dialReadiness', () => READY);
  atOnce.set('loadCopilotPanel', ({ opportunityId }) => ({
    ...copilotPanel('a'),
    opportunityId,
  }));
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  // React joins what is pending across roots, so an answer still held would stay with the next test.
  for (const call of [...sent.values()].flat()) await call.lose();
  act(() => {
    root.unmount();
  });
  host.remove();
  vi.useRealTimers();
});

/** Lets the answers given at once land. */
async function settled(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
}

const calls = (name: string): Sent[] => sent.get(name) ?? [];
/** The last call of an action. */
function last(name: string): Sent {
  const call = calls(name).at(-1);
  if (call === undefined) throw new Error(`nothing sent to ${name}`);
  return call;
}

async function mount(node: ReactNode): Promise<void> {
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        {node}
      </NextIntlClientProvider>,
    );
    await settled();
  });
}

const text = () => host.textContent;
const buttons = () => [...host.querySelectorAll('button')];
/** The first button whose words hold `words`. */
function button(words: string): HTMLButtonElement {
  const found = buttons().find((b) => b.textContent.includes(words));
  if (found === undefined) throw new Error(`no button ${words}`);
  return found;
}
async function click(target: HTMLElement): Promise<void> {
  await act(async () => {
    target.click();
    await settled();
  });
}
async function press(key: string): Promise<void> {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    await settled();
  });
}

const heading = () => host.querySelector('#calling-lead, #converting-lead')?.textContent;
/** Asks for a lead from the queue or the board, without its answer. */
const ask = (who: Who) => click(button(NAMES[who]));
/** Answers the last lead asked for. */
const arrive = (who: Who) => last('loadCallLead').ok(lead(who));
async function open(who: Who): Promise<void> {
  // The board's card, not the list of what to do next, which names the lead too.
  await click(
    buttons()
      .filter((b) => b.textContent.includes(NAMES[who]))
      .at(-1) ?? host,
  );
  await arrive(who);
  expect(heading()).toBe(NAMES[who]);
}

const screens = [
  {
    name: 'Calling',
    start: (companies?: Record<number, string>) =>
      mount(<CallingScreen initialQueue={queue} initialLead={lead('a')} companies={companies} />),
  },
  {
    name: 'Converting',
    start: async (companies?: Record<number, string>) => {
      await mount(<ConvertingScreen initialBoard={board} canWrite companies={companies} />);
      await open('a');
    },
  },
];

/** Searches the workspace for leads, and answers with these. */
async function search(hits: LeadSearchHitDto[]): Promise<void> {
  const box = host.querySelector<HTMLInputElement>('input[type="search"]');
  if (box === null) throw new Error('no search');
  box.value = 'Dhanna';
  await act(async () => {
    box.form?.requestSubmit();
    await settled();
  });
  await last('searchCallLeads').ok(hits);
}
const results = () =>
  [...host.querySelectorAll(`[aria-label="${en.calling.search.results}"] button`)].map(
    (b) => b.textContent,
  );

// One customer of two companies is a lead of each: the call's number, its consent and its outcome
// go to the company of the one opened, so it is told apart before the call and during it.
describe.each(screens)('$name, a customer of several companies', ({ start }) => {
  const COMPANIES = { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' };
  const hit = (who: Who, entityId: number): LeadSearchHitDto => ({
    id: leadId(who),
    entityId,
    pipelineKey: 'farmer_pumps',
    state: 'open',
    customerName: NAMES.a,
    village: 'Bagru',
  });

  it('names the company on each lead found and on the one that opens', async () => {
    await start(COMPANIES);
    expect(
      host.querySelector('section:has(#calling-lead, #converting-lead)')?.textContent,
    ).toContain(COMPANIES[1]);
    await search([hit('b', 1), hit('c', 2)]);
    expect(results()).toEqual([
      `${NAMES.a} · Bagru ${COMPANIES[1]}`,
      `${NAMES.a} · Bagru ${COMPANIES[2]}`,
    ]);
    await click(button(COMPANIES[2]));
    expect(last('loadCallLead').input).toEqual({ entityId: 2, opportunityId: leadId('c') });
    await last('loadCallLead').ok({ ...lead('c'), customerName: NAMES.a, entityId: 2 });
    expect(heading()).toBe(NAMES.a);
    const open = host.querySelector('section:has(#calling-lead, #converting-lead)')?.textContent;
    expect(open).toContain(COMPANIES[2]);
    expect(open).not.toContain(COMPANIES[1]);
  });

  it('names none while one company is viewed', async () => {
    await start();
    await search([hit('b', 1)]);
    expect(results()).toEqual([`${NAMES.a} · Bagru`]);
    expect(text()).not.toContain(COMPANIES[1]);
  });
});

describe('Calling, the next page of a queue', () => {
  it('does not repeat a lead whose place changed between the two pages', async () => {
    const first = { ...queue, items: [queueItem('a'), queueItem('b')], nextCursor: 'next' };
    await mount(<CallingScreen initialQueue={first} initialLead={null} companies={undefined} />);
    atOnce.set('listCallQueue', () => ({ ...queue, items: [queueItem('b'), queueItem('c')] }));
    await click(button(en.common.loadMore));
    const shown = [...host.querySelectorAll('ol button')].map((b) =>
      WHO.find((who) => b.textContent.includes(NAMES[who])),
    );
    expect(shown).toEqual(['a', 'b', 'c']);
  });
});

describe.each(screens)('$name, one lead after another', ({ start }) => {
  it('saves a call with the moment its number was shown', async () => {
    await start();
    await press('d');
    await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
    expect(text()).toContain(en.calling.lead.numberLabel);
    await press('3');
    expect(last('logCall').input).toMatchObject({ opportunityId: leadId('a'), startedAt: NOW });
  });

  it('drops the number and its moment once another lead opens', async () => {
    await start();
    await press('d');
    await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
    await open('b');
    await open('a');
    await press('3');
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
    expect(last('logCall').input).not.toHaveProperty('startedAt');
    expect(text()).not.toContain(en.calling.lead.numberLabel);
  });

  it('drops a number that comes after another lead opened', async () => {
    await start();
    await press('d');
    const late = last('dialNumber');
    await open('b');
    await late.ok({ e164: '+919800000191', dialledAt: NOW });
    await open('a');
    expect(text()).not.toContain(en.calling.lead.numberLabel);
  });

  it('names the customer whose call was not saved until it is saved', async () => {
    const note = en.calling.unsaved.refused.replace('{name}', NAMES.a);
    await start();
    await press('3');
    await ask('b');
    await last('logCall').refuse('outside_calling_hours');
    await arrive('b');
    expect(text()).toContain(note);
    // Another lead's saved call, after which that lead is read again, does not take it away.
    await press('3');
    await last('logCall').ok(SAVED);
    await arrive('b');
    await open('c');
    expect(text()).toContain(note);
    // Its button opens the lead, which says why; it goes once the call is saved.
    await click(button(en.calling.unsaved.open));
    await arrive('a');
    expect(text()).not.toContain(note);
    expect(text()).toContain(en.errors.outside_calling_hours);
    await press('3');
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
    await last('logCall').ok(SAVED);
    await arrive('a');
    expect(text()).not.toContain(en.errors.outside_calling_hours);
    await open('b');
    expect(text()).not.toContain(note);
  });

  it('asks the caller to check a call whose answer was lost, until the message is closed', async () => {
    const note = en.calling.unsaved.unsure.replace('{name}', NAMES.a);
    await start();
    await press('3');
    await ask('b');
    await last('logCall').lose();
    await arrive('b');
    expect(text()).toContain(note);
    await click(button(en.common.close));
    expect(text()).not.toContain(note);
  });

  it('asks again whether Call is offered after a pause or on another lead, never at once', async () => {
    vi.useFakeTimers();
    atOnce.delete('dialReadiness');
    await start();
    const pass = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
    const already = calls('dialReadiness').length;
    await last('dialReadiness').lose();
    await pass(READY_RETRY_MS - 1_000);
    expect(calls('dialReadiness')).toHaveLength(already);
    await pass(1_000);
    expect(calls('dialReadiness')).toHaveLength(already + 1);
    await last('dialReadiness').lose();
    await open('b');
    expect(calls('dialReadiness')).toHaveLength(already + 2);
    await last('dialReadiness').ok(READY);
    await pass(3 * READY_RETRY_MS);
    await open('a');
    expect(calls('dialReadiness')).toHaveLength(already + 2);
    expect(text()).toContain(en.calling.bar.title);
  });

  it('opens a lead on its first answer, however often it was asked for', async () => {
    await start();
    const already = calls('loadCallLead').length;
    await ask('b');
    await ask('b');
    await ask('b');
    expect(calls('loadCallLead')).toHaveLength(already + 1);
    await arrive('b');
    expect(heading()).toBe(NAMES.b);
    // One that did not load is asked for again.
    await ask('c');
    await last('loadCallLead').lose();
    await ask('c');
    expect(calls('loadCallLead')).toHaveLength(already + 3);
    await arrive('c');
    expect(heading()).toBe(NAMES.c);
  });

  it('offers no number on the lead being left', async () => {
    await start();
    const show = () => button(en.calling.lead.showNumber);
    expect(show().disabled).toBe(false);
    await ask('b');
    expect(show().disabled).toBe(true);
    await arrive('b');
    expect(show().disabled).toBe(false);
  });

  it('keeps a refusal of the number, of Call and of an approval with its own lead', async () => {
    atOnce.set('loadCopilotPanel', ({ opportunityId }) => ({
      ...copilotPanel('a', ...(opportunityId === leadId('a') ? [1] : [])),
      opportunityId,
    }));
    await start();
    await press('d');
    await last('dialNumber').refuse('outside_calling_hours');
    await click(host.querySelector<HTMLElement>('[data-testid="call-bar"] button') ?? host);
    await last('dialCall').refuse('internal');
    await press('a');
    await last('approve').refuse('forbidden');
    const refusals = [en.errors.outside_calling_hours, en.errors.internal, en.errors.forbidden];
    for (const sentence of refusals) expect(text()).toContain(sentence);
    await open('b');
    for (const sentence of refusals) expect(text()).not.toContain(sentence);
  });

  it('decides each suggestion under a key of its own, and the same one again under the same', async () => {
    atOnce.set('loadCopilotPanel', () => copilotPanel('a', 1, 2));
    await start();
    const [first, second] = buttons().filter((b) => b.textContent.startsWith('Approve'));
    if (first === undefined || second === undefined) throw new Error('two suggestions');
    await click(first);
    await last('approve').lose();
    await click(first);
    expect(last('approve').key).toBe(calls('approve')[0]?.key);
    await last('approve').lose();
    await click(second);
    expect(last('approve').input.itemId).toBe(suggestion('a', 2).id);
    expect(last('approve').key).not.toBe(calls('approve')[0]?.key);
  });
});

describe('Converting, a lead on its way', () => {
  it('opens on the part last asked for', async () => {
    await mount(<ConvertingScreen initialBoard={board} canWrite companies={undefined} />);
    await click(button(en.converting.next.rule.callback_due));
    await click(button(en.converting.next.rule.sizing_missing));
    expect(calls('loadCallLead')).toHaveLength(1);
    await arrive('b');
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      en.converting.panel.sizing,
    );
  });
});

// An Executive changed the call results while the caller had the lead open: the result that was
// pressed is no longer there. Its key may now stand for another one, which is never saved for it.
describe.each(screens)('$name, call results changed meanwhile', ({ start }) => {
  it('brings the new list by itself, and saves nothing until the caller chooses again', async () => {
    await start();
    const read = calls('loadCallLead').length;
    await press('3');
    expect(last('logCall').input).toMatchObject({ dispositionId: id('e003') });
    await last('logCall').refuse('disposition_not_offered');
    expect(text()).toContain(en.errors.disposition_not_offered);
    expect(calls('loadCallLead')).toHaveLength(read + 1);

    const [old] = lead('a').dispositions;
    if (old === undefined) throw new Error('no call result');
    await last('loadCallLead').ok({
      ...lead('a'),
      dispositions: [{ ...old, id: id('e009'), code: 'switched_off', label: 'Phone switched off' }],
    });
    expect(button('Phone switched off').disabled).toBe(false);
    expect(buttons().some((b) => b.textContent.includes('Not reachable'))).toBe(false);
    expect(text()).toContain(en.errors.disposition_not_offered);
    expect(calls('logCall')).toHaveLength(1);

    await press('3');
    expect(last('logCall').input).toMatchObject({ dispositionId: id('e009') });
    expect(calls('logCall')).toHaveLength(2);
  });

  it('closes the detail asked for a result that is gone', async () => {
    const [old] = lead('a').dispositions;
    if (old === undefined) throw new Error('no call result');
    await start();
    await click(button(NAMES.c));
    await last('loadCallLead').ok({
      ...lead('c'),
      dispositions: [{ ...old, nextAction: 'not_interested', label: 'Not interested' }],
    });
    await press('3');
    const dialog = () => document.querySelector('[role="dialog"]');
    // Its code is fetched when it is first asked.
    await act(async () => {
      await vi.waitFor(() => {
        expect(dialog()).not.toBeNull();
      });
    });
    const form = dialog()?.querySelector('form');
    if (form == null) throw new Error('no question for the reason');
    await act(async () => {
      form.requestSubmit();
      await settled();
    });
    await last('logCall').refuse('disposition_not_offered');
    expect(dialog()).toBeNull();
    expect(text()).toContain(en.errors.disposition_not_offered);
  });
});
