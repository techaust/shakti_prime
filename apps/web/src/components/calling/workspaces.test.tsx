// @vitest-environment jsdom
import type {
  CallQueueItemDto,
  ConvertingBoardDto,
  CopilotPanelDto,
  InboxItemDto,
  LeadPageDto,
  LeadSearchHitDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import { leadFixture } from '../leads/lead-fixture';
import { askBeforeLeaving } from '../screens/unsaved';

// The two calling workspaces in a page of their own (jsdom), with the server's answers held and
// given by hand: what a caller sees and sends when an answer is slow, refused or lost. The reads a
// test does not name answer at once, as React keeps every pending mark until the last answer is in.

/** One call of an action: its details, its key, and its answer, given by the test. */
interface Sent {
  input: Record<string, unknown>;
  key: unknown;
  /** Answers with the data. */
  ok: (data: unknown) => Promise<void>;
  /** Refuses with an error key, and with what else the answer says. */
  refuse: (error: string, more?: object) => Promise<void>;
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
          refuse: (error, more = {}) =>
            settle(() => {
              resolve({ ok: false, error, ...more } as ActionResult<unknown>);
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
  recheckCallQueue: action('recheckCallQueue'),
  logCall: action('logCall'),
  planCall: action('planCall'),
  searchCallLeads: action('searchCallLeads'),
}));
vi.mock('../../actions/leads-page', () => ({
  loadLeadPage: action('loadLeadPage'),
  recheckLeadPage: action('recheckLeadPage'),
  listLeadPeople: action('listLeadPeople'),
  customerHolder: action('customerHolder'),
}));
vi.mock('../../actions/converting', () => ({
  loadConvertingBoard: action('loadBoard'),
  recheckConvertingBoard: action('recheckBoard'),
}));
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
vi.mock('../converting/quote-panel', () => ({ QuotePanel: () => null }));

const { CallingScreen } = await import('./calling-screen');
const { ConvertingScreen } = await import('../converting/converting-screen');
const { READY_RETRY_MS } = await import('./use-dialling');
const { READ_AGAIN_MS } = await import('./use-read-again');
// These come beside the page's own code: fetched before the first test, they are there at once in
// each, on a busy machine too.
await Promise.all([
  import('./call-area'),
  import('./outcomes'),
  import('./outcome-dialog'),
  import('./last-call-line'),
  import('../leads/lead-band'),
]);

const NOW = '2030-03-05T10:00:00.000Z';
const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;
const NAMES = { a: 'Dhanna Ram Bairwa', b: 'Hari Singh Shekhawat', c: 'Bhanwari Devi Jat' };
type Who = keyof typeof NAMES;
const WHO: readonly Who[] = ['a', 'b', 'c'];
const leadId = (who: Who) => id(`c00${who}`);

const lead = (who: Who): LeadPageDto =>
  leadFixture({
    opportunityId: leadId(who),
    accountId: id(`d00${who}`),
    customerName: NAMES[who],
  });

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
  onDnd: false,
});
const queue = {
  items: WHO.map(queueItem),
  nextCursor: null,
  asOf: NOW,
  counts: { now: WHO.length, later: 0 },
};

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
    sizeGap: 'size_missing',
    quoteReady: false,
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
/** A company with no line of its own: Call shows the number. */
const NO_LINE = { ...READY, available: false };
const PLAN = {
  purpose: 'service',
  purposeReason: 'service_enquiry',
  callerId: '+911600000001',
  dndCheckedAt: null,
  allowed: true,
  refusals: [],
};
const HOUR = 3_600_000;
/** The plan of a call as the server answers it now, by a clock `ahead` of the browser's. */
const planNow = (ahead = 0, hoursLeft = 8 * HOUR) => ({
  ...PLAN,
  asOf: new Date(Date.now() + ahead).toISOString(),
  hoursTurnAt: new Date(Date.now() + ahead + hoursLeft).toISOString(),
});
/** A call placed on the company's line. */
const placed = (who: Who) => ({
  id: id(`b00${who}`),
  entityId: 1,
  opportunityId: leadId(who),
  status: 'in_progress',
  startedAt: NOW,
  answeredAt: NOW,
  endedAt: null,
  durationS: null,
});
const SAVED = { nextCall: null, attemptsUsedUp: false, nextAction: 'retry' };

let root: Root;
let host: HTMLElement;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  readFor = 0;
  vi.spyOn(performance, 'now').mockImplementation(() => clockNow() + readFor);
  sent.clear();
  atOnce.clear();
  window.localStorage.clear();
  // jsdom lays nothing out, so it does not scroll either.
  Element.prototype.scrollIntoView = () => undefined;
  // Nor does anything change its size, which the page's bar of buttons watches.
  globalThis.ResizeObserver = class {
    observe = vi.fn();
    unobserve = vi.fn();
    disconnect = vi.fn();
  };
  atOnce.set('planCall', () => planNow());
  atOnce.set('listCallQueue', () => queue);
  atOnce.set('loadLeadPage', ({ opportunityId }) =>
    lead(WHO.find((who) => leadId(who) === opportunityId) ?? 'a'),
  );
  atOnce.set('loadBoard', () => board);
  atOnce.set('dialReadiness', () => READY);
  // The calls the tests before this one left were saved elsewhere meanwhile.
  atOnce.set('providerCallStatus', () => ({ ...placed('a'), callId: id('b0ff') }));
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
  vi.restoreAllMocks();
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
async function press(key: string, { repeat = false } = {}): Promise<void> {
  await act(async () => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true }));
    await settled();
  });
}

const NOT_CALLED = en.calling.notCalled;
/** How long questions were read in this test, in milliseconds, which no test waits for. */
let readFor = 0;
const clockNow = performance.now.bind(performance);
/** The question about a result for a customer nobody called, which stands outside the page. */
const asked = () => document.querySelector('[role="alertdialog"]');
/** The same, once its code is here, which comes when it is first asked. */
async function question(): Promise<Element | null> {
  for (let tries = 0; asked() === null && tries < 1_000; tries += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 5)));
  }
  return asked();
}
/** Answers it, by the words of its button, once a person has read it (or `after` so long). */
async function answer(words: string, after = 1_000): Promise<void> {
  await question();
  readFor += after;
  const found = [...(asked()?.querySelectorAll('button') ?? [])].find(
    (b) => b.textContent === words,
  );
  if (found === undefined) throw new Error(`the question has no ${words}`);
  await click(found);
}
/** Picks an outcome on a lead called from another phone, and says that it is meant. */
async function pick(key = '3'): Promise<void> {
  await press(key);
  await answer(NOT_CALLED.save);
}

const heading = () => host.querySelector('h1')?.textContent;
/** The rows of the list that name a customer; the last is the one of the list, not of a group above. */
const row = (who: Who) =>
  buttons()
    .filter((b) => b.closest('li') !== null && b.textContent.includes(NAMES[who]))
    .at(-1) ?? host;
/** Asks for a lead from the list, without its answer where the test holds it. */
const ask = (who: Who) => click(row(who));
/** Answers the last lead asked for. */
const arrive = (who: Who) => last('loadLeadPage').ok(lead(who));
/** The answers of `loadLeadPage` are given by hand from here on. */
const holdLeads = () => atOnce.delete('loadLeadPage');
async function open(who: Who): Promise<void> {
  await ask(who);
  expect(heading()).toContain(NAMES[who]);
}
/** The ten seconds of the last outcome end at once, as when the person leaves the page. */
async function sendNow(): Promise<void> {
  await act(async () => {
    window.dispatchEvent(new Event('pagehide'));
    await settled();
  });
}
/** The Call button of the open lead. */
const callButton = () => button(en.calling.bar.dial);

const companies = { 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' };
const calling = (severalCompanies = false) => (
  <CallingScreen
    initialQueue={queue}
    initialLead={lead('a')}
    companies={companies}
    severalCompanies={severalCompanies}
  />
);
const converting = (severalCompanies = false) => (
  <ConvertingScreen
    initialBoard={board}
    initialLead={lead('a')}
    companies={companies}
    severalCompanies={severalCompanies}
  />
);

const screens = [
  {
    name: 'Calling',
    start: () => mount(calling()),
    /** Where an outcome is picked: the outcomes always stand on the page. */
    toOutcomes: () => Promise.resolve(),
  },
  {
    name: 'Converting',
    start: async () => {
      await mount(converting());
      const all = [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')].at(-1);
      await click(all ?? host);
    },
    /** `L` opens the calls, where the outcomes are. */
    toOutcomes: () => press('l'),
  },
];

describe.each(screens)('$name, one lead after another', ({ start, toOutcomes }) => {
  /** Picks the outcome of a call made from another phone and lets its ten seconds end. */
  const save = async () => {
    await toOutcomes();
    await pick();
    await sendNow();
  };

  it('saves a call with the moment its number was shown', async () => {
    atOnce.set('dialReadiness', () => NO_LINE);
    await start();
    await press('d');
    await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
    expect(text()).toContain(en.calling.lead.numberLabel);
    await toOutcomes();
    await press('3');
    // Whoever called from here is asked nothing.
    expect(asked()).toBeNull();
    await sendNow();
    expect(last('logCall').input).toMatchObject({ opportunityId: leadId('a'), startedAt: NOW });
  });

  it('drops the number and its moment once another lead opens', async () => {
    atOnce.set('dialReadiness', () => NO_LINE);
    await start();
    await press('d');
    await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
    await open('b');
    await open('a');
    expect(text()).not.toContain(en.calling.lead.numberLabel);
    await save();
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
    expect(last('logCall').input.startedAt).not.toBe(NOW);
  });

  it('drops a number that comes after another lead opened', async () => {
    atOnce.set('dialReadiness', () => NO_LINE);
    await start();
    await press('d');
    const late = last('dialNumber');
    await open('b');
    await late.ok({ e164: '+919800000191', dialledAt: NOW });
    await open('a');
    expect(text()).not.toContain(en.calling.lead.numberLabel);
  });

  it('sends nothing while an outcome can be taken back, and nothing after Undo', async () => {
    await start();
    await toOutcomes();
    await pick();
    expect(calls('logCall')).toHaveLength(0);
    expect(text()).toContain(NAMES.a);
    await click(button(en.calling.lastCall.undo));
    expect(heading()).toContain(NAMES.a);
    await sendNow();
    expect(calls('logCall')).toHaveLength(0);
    // The result given instead was meant: it is of the same call, and is asked nothing.
    await press('3');
    expect(asked()).toBeNull();
    await sendNow();
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
  });

  it('waits with Call until it is known whether the company has a line', async () => {
    atOnce.delete('dialReadiness');
    await start();
    expect(callButton().disabled).toBe(true);
    await press('d');
    expect(calls('dialNumber')).toHaveLength(0);
    await last('dialReadiness').ok(READY);
    expect(callButton().disabled).toBe(false);
    await press('d');
    expect(calls('dialNumber')).toHaveLength(0);
    expect(calls('dialCall')).toHaveLength(1);
  });

  // An outcome belongs to a customer somebody was called about (the review of vs-leads, finding 1).
  it.each([
    ['a key', () => press('3')],
    ['the pointer or a thumb', () => click(button('Not reachable'))],
  ])('asks before it saves a result of a customer nobody called, by %s', async (_, choose) => {
    await start();
    await toOutcomes();
    await choose();
    expect((await question())?.textContent).toContain(NOT_CALLED.title.replace('{name}', NAMES.a));
    await answer(NOT_CALLED.keep);
    await sendNow();
    expect(calls('logCall')).toHaveLength(0);
    expect(heading()).toContain(NAMES.a);
    // Called from another phone, the result is meant, and is saved.
    await choose();
    await answer(NOT_CALLED.save);
    await sendNow();
    expect(calls('logCall')).toHaveLength(1);
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
  });

  it('takes a key once, however long it is held', async () => {
    await start();
    await toOutcomes();
    await press('3', { repeat: true });
    await press('d', { repeat: true });
    expect(asked()).toBeNull();
    expect(calls('dialCall')).toHaveLength(0);
    await press('d');
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    await press('3');
    for (let i = 0; i < 20; i += 1) await press('3', { repeat: true });
    expect(asked()).toBeNull();
    await sendNow();
    expect(calls('logCall').map((call) => call.input.opportunityId)).toEqual([leadId('a')]);
  });

  it('asks nothing after Call, and links the call to its result', async () => {
    await start();
    await toOutcomes();
    await press('d');
    // While the line is being called no outcome can be picked, and the buttons say so.
    expect(button('Not reachable').disabled).toBe(true);
    await press('3');
    expect(asked()).toBeNull();
    expect(text()).not.toContain(en.calling.lastCall.undo);
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    await press('3');
    expect(asked()).toBeNull();
    await sendNow();
    expect(last('logCall').input).toMatchObject({ providerCallId: placed('a').id });
  });

  it('asks nothing once Call is pressed, though the number is still on its way', async () => {
    atOnce.set('dialReadiness', () => NO_LINE);
    await start();
    await toOutcomes();
    await press('d');
    await press('3');
    expect(asked()).toBeNull();
    await sendNow();
    expect(calls('logCall')).toHaveLength(1);
  });

  it('counts a call from the press by the server’s clock, however wrong the computer’s is', async () => {
    atOnce.set('planCall', () => planNow(2 * HOUR));
    await start();
    await save();
    const started = Date.parse(String(last('logCall').input.startedAt));
    expect(Math.abs(started - (Date.now() + 2 * HOUR))).toBeLessThan(5_000);
  });

  it('names a call left without its result until that is saved, on the next page too', async () => {
    const note = en.calling.lastCall.left.replace('{name}', NAMES.a);
    await start();
    await press('d');
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    expect(text()).not.toContain(note);
    await open('b');
    expect(text()).toContain(note);
    // The page is left and another that calls is opened: the server says that nobody saved it.
    await act(async () => {
      root.unmount();
      await settled();
    });
    root = createRoot(host);
    atOnce.delete('providerCallStatus');
    await start();
    await toOutcomes();
    // Until the server has said so, no result is taken for its lead beside the call.
    expect(button('Not reachable').disabled).toBe(true);
    await last('providerCallStatus').ok({ ...placed('a'), callId: null });
    expect(button('Not reachable').disabled).toBe(false);
    await open('b');
    expect(text()).toContain(note);
    await click(button(en.calling.unsaved.open));
    expect(heading()).toContain(NAMES.a);
    expect(text()).not.toContain(note);
    await toOutcomes();
    await press('3');
    expect(asked()).toBeNull();
    await sendNow();
    expect(last('logCall').input).toMatchObject({ providerCallId: placed('a').id });
    await last('logCall').ok(SAVED);
    await open('b');
    expect(text()).not.toContain(note);
  });

  it('names no call that was saved elsewhere meanwhile', async () => {
    await start();
    await press('d');
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    await act(async () => {
      root.unmount();
      await settled();
    });
    root = createRoot(host);
    atOnce.delete('providerCallStatus');
    await start();
    await last('providerCallStatus').ok({ ...placed('a'), callId: id('b0ff') });
    await open('b');
    expect(text()).not.toContain(en.calling.lastCall.left.replace('{name}', NAMES.a));
  });

  describe('as time passes', () => {
    const pass = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });

    it('reads the open lead again each minute, and not while an outcome waits', async () => {
      vi.useFakeTimers();
      atOnce.set('recheckLeadPage', () => ({ ...lead('a'), consentWithdrawn: true }));
      atOnce.set('recheckCallQueue', () => queue);
      atOnce.set('recheckBoard', () => board);
      await start();
      await pass(READ_AGAIN_MS);
      expect(calls('recheckLeadPage')).toHaveLength(1);
      expect(last('recheckLeadPage').input).toEqual({ entityId: 1, opportunityId: leadId('a') });
      // What a colleague changed meanwhile stands on the page before anything is pressed.
      expect(text()).toContain(en.calling.plan.doNotCall);
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      document.body.append(dialog);
      await pass(READ_AGAIN_MS);
      dialog.remove();
      expect(calls('recheckLeadPage')).toHaveLength(1);
    });

    it('takes “You may call” from the page as the calling hours end', async () => {
      vi.useFakeTimers();
      atOnce.set('planCall', () => planNow(0, 5 * 60_000));
      await start();
      expect(text()).toContain(en.calling.plan.mayCall);
      const already = calls('planCall').length;
      await pass(4 * 60_000);
      expect(calls('planCall')).toHaveLength(already);
      atOnce.set('planCall', () => ({
        ...planNow(0, 12 * HOUR),
        allowed: false,
        refusals: ['outside_calling_hours'],
      }));
      await pass(60_000);
      expect(calls('planCall')).toHaveLength(already + 1);
      expect(text()).not.toContain(en.calling.plan.mayCall);
      expect(text()).toContain(en.calling.plan.refusal.outside_calling_hours);
    });
  });

  it('leaves the keys to an open menu', async () => {
    await start();
    await toOutcomes();
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    document.body.append(menu);
    await press('3');
    await press('d');
    await press('n');
    menu.remove();
    expect(asked()).toBeNull();
    expect(calls('dialCall')).toHaveLength(0);
    expect(heading()).toContain(NAMES.a);
  });

  it('leaves the keys to a box the person types in', async () => {
    await start();
    await toOutcomes();
    const box = host.querySelector<HTMLInputElement>('input[type="search"]');
    await act(async () => {
      for (const key of ['3', 'd', 'n']) {
        box?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      }
      await settled();
    });
    expect(asked()).toBeNull();
    expect(calls('dialCall')).toHaveLength(0);
    expect(heading()).toContain(NAMES.a);
  });

  it('saves a held result before a sign-out, and asks when it did not go through', async () => {
    const go = vi.fn();
    const signOut = () =>
      act(async () => {
        askBeforeLeaving(go);
        await settled();
      });
    const wayOut = () => document.querySelector('[role="dialog"], [role="alertdialog"]');
    await start();
    await toOutcomes();
    await pick();
    await signOut();
    // It goes at once, and the person waits for its answer.
    expect(text()).toContain(en.calling.leaving.waiting);
    await last('logCall').refuse('outside_calling_hours');
    expect(go).not.toHaveBeenCalled();
    expect(wayOut()?.textContent).toContain(en.calling.leaving.title);
    expect(wayOut()?.textContent).toContain(`your call with ${NAMES.a} has not gone through`);
    const inQuestion = (words: string) =>
      [...(wayOut()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === words) ??
      host;
    await click(inQuestion(en.unsaved.keep));
    expect(wayOut()).toBeNull();
    expect(go).not.toHaveBeenCalled();
    await open('b');
    await toOutcomes();
    await pick();
    await signOut();
    await last('logCall').ok(SAVED);
    expect(go).toHaveBeenCalledOnce();
    expect(wayOut()).toBeNull();
  });

  it('names the customer whose call was not saved until it is saved', async () => {
    const note = en.calling.unsaved.refused.replace('{name}', NAMES.a);
    await start();
    await save();
    const refused = last('logCall');
    await open('b');
    await refused.refuse('outside_calling_hours');
    expect(text()).toContain(note);
    // Another lead's saved call does not take it away.
    await save();
    expect(last('logCall').input.opportunityId).toBe(leadId('b'));
    await last('logCall').ok(SAVED);
    await open('c');
    expect(text()).toContain(note);
    // Its button opens the lead, which says why; it goes once the call is saved.
    await click(button(en.calling.unsaved.open));
    expect(heading()).toContain(NAMES.a);
    expect(text()).not.toContain(note);
    expect(text()).toContain(en.errors.outside_calling_hours);
    // The person meant it the first time, so the same result again is asked nothing.
    await toOutcomes();
    await press('3');
    expect(asked()).toBeNull();
    await sendNow();
    expect(last('logCall').input.opportunityId).toBe(leadId('a'));
    await last('logCall').ok(SAVED);
    expect(text()).not.toContain(en.errors.outside_calling_hours);
    await open('b');
    expect(text()).not.toContain(note);
  });

  it('asks the caller to check a call whose answer was lost, until the message is closed', async () => {
    const note = en.calling.unsaved.unsure.replace('{name}', NAMES.a);
    await start();
    await save();
    const lost = last('logCall');
    await open('b');
    await lost.lose();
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
    // Past the moment after the page opens at which it reads again what it missed.
    await pass(1_000);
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
    expect(text()).toContain(en.calling.bar.howItWorks);
  });

  it('asks again whether Call is offered by the one press that reads the page again', async () => {
    atOnce.delete('dialReadiness');
    await start();
    const already = calls('dialReadiness').length;
    await last('dialReadiness').lose();
    await click(button(en.signal.retry));
    expect(calls('dialReadiness')).toHaveLength(already + 1);
    await last('dialReadiness').ok(READY);
    expect(text()).not.toContain(en.signal.title);
    expect(text()).toContain(en.calling.bar.howItWorks);
  });

  it('opens a lead on its first answer, however often it was asked for', async () => {
    vi.useFakeTimers();
    await start();
    // Past the moment after the page opens at which it reads again what it missed.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    holdLeads();
    const already = calls('loadLeadPage').length;
    await ask('b');
    await ask('b');
    await ask('b');
    expect(calls('loadLeadPage')).toHaveLength(already + 1);
    await arrive('b');
    expect(heading()).toContain(NAMES.b);
    // One that did not load is asked for again.
    await ask('c');
    await last('loadLeadPage').lose();
    await ask('c');
    expect(calls('loadLeadPage')).toHaveLength(already + 3);
    await arrive('c');
    expect(heading()).toContain(NAMES.c);
  });

  it('calls nobody on the lead being left', async () => {
    await start();
    holdLeads();
    expect(callButton().disabled).toBe(false);
    await ask('b');
    expect(callButton().disabled).toBe(true);
    await press('d');
    expect(calls('dialCall')).toHaveLength(0);
    await arrive('b');
    expect(callButton().disabled).toBe(false);
  });

  it('keeps a refusal of Call and of an approval with its own lead', async () => {
    atOnce.set('loadCopilotPanel', ({ opportunityId }) => ({
      ...copilotPanel('a', ...(opportunityId === leadId('a') ? [1] : [])),
      opportunityId,
    }));
    await start();
    await press('d');
    await last('dialCall').refuse('outside_calling_hours');
    await press('a');
    await last('approve').refuse('forbidden');
    const refusals = [en.errors.outside_calling_hours, en.errors.forbidden];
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

  it('says once that there is no signal, and reads again what it missed by one press', async () => {
    await start();
    holdLeads();
    await ask('b');
    await last('loadLeadPage').lose();
    const { title, retry } = en.signal;
    expect(text().split(title)).toHaveLength(2);
    expect(text()).not.toContain(en.errors.internal);
    await click(button(retry));
    await last('loadLeadPage').ok(lead('b'));
    expect(text()).not.toContain(title);
  });
});

/** Searches for leads, and answers with these. */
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

// One customer of two companies is a lead of each: the call's number, its consent and its outcome
// go to the company of the one opened, so it is told apart before the call and during it.
describe.each([
  { name: 'Calling', screen: calling },
  { name: 'Converting', screen: converting },
])('$name, a customer of several companies', ({ screen }) => {
  const hit = (who: Who, entityId: number): LeadSearchHitDto => ({
    id: leadId(who),
    entityId,
    pipelineKey: 'farmer_pumps',
    state: 'open',
    customerName: NAMES.a,
    village: 'Bagru',
  });
  const results = () =>
    [...host.querySelectorAll(`[aria-label="${en.calling.search.results}"] button`)].map(
      (b) => b.textContent,
    );
  /** The open lead's name with the line under it. */
  const header = () =>
    host.querySelector('h1')?.parentElement?.parentElement?.parentElement?.textContent;

  it('names the company on each lead found and on the one that opens', async () => {
    await mount(screen(true));
    expect(header()).toContain(companies[1]);
    await search([hit('b', 1), hit('c', 2)]);
    expect(results()[0]).toContain(companies[1]);
    expect(results()[1]).toContain(companies[2]);
    atOnce.set('loadLeadPage', () => ({ ...lead('c'), customerName: NAMES.a, entityId: 2 }));
    await click(button(companies[2]));
    expect(last('loadLeadPage').input).toEqual({ entityId: 2, opportunityId: leadId('c') });
    expect(header()).toContain(companies[2]);
    expect(header()).not.toContain(companies[1]);
  });

  it('names none in the list while one company is viewed', async () => {
    await mount(screen());
    await search([hit('b', 1)]);
    expect(results()[0]).not.toContain(companies[1]);
  });
});

describe('Calling, one call after another', () => {
  it.each([
    ['a key', () => press('3')],
    ['the pointer or a thumb', () => click(button('Not reachable'))],
  ])(
    'asks at a second press on the next customer, and saves the first alone, by %s',
    async (_, choose) => {
      atOnce.set('dialReadiness', () => NO_LINE);
      await mount(calling());
      await press('d');
      await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
      await choose();
      expect(heading()).toContain(NAMES.b);
      await choose();
      expect((await question())?.textContent).toContain(
        NOT_CALLED.title.replace('{name}', NAMES.b),
      );
      // A third press of the same finger, on the question that has just come, leaves it standing.
      await answer(NOT_CALLED.save, 0);
      expect(asked()).not.toBeNull();
      await answer(NOT_CALLED.keep);
      await sendNow();
      expect(calls('logCall').map((call) => call.input.opportunityId)).toEqual([leadId('a')]);
    },
  );

  it('does not repeat a lead whose place changed between two pages of the queue', async () => {
    const first = { ...queue, items: [queueItem('a'), queueItem('b')], nextCursor: 'next' };
    await mount(
      <CallingScreen
        initialQueue={first}
        initialLead={null}
        companies={companies}
        severalCompanies={false}
      />,
    );
    atOnce.set('listCallQueue', () => ({ ...queue, items: [queueItem('b'), queueItem('c')] }));
    await click(button(en.calling.queue.more));
    const shown = [...host.querySelectorAll('li button')].flatMap(
      (b) => WHO.find((who) => b.textContent.includes(NAMES[who])) ?? [],
    );
    expect(shown).toEqual(['a', 'b', 'c']);
  });

  it('never opens a lead by itself whose own call still waits for its result', async () => {
    await mount(calling());
    await press('d');
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    await press('n');
    expect(heading()).toContain(NAMES.b);
    await pick();
    expect(heading()).toContain(NAMES.c);
    await pick();
    // Only the first is left, and it is named with its button, not opened under the finger.
    expect(heading()).not.toContain(NAMES.a);
    expect(text()).toContain(en.calling.lastCall.left.replace('{name}', NAMES.a));
    await press('3');
    expect(asked()).toBeNull();
    await click(button(en.calling.unsaved.open));
    expect(heading()).toContain(NAMES.a);
  });

  it('asks again on a lead whose outcome was taken back, once it was left', async () => {
    await mount(calling());
    await pick();
    await click(button(en.calling.lastCall.undo));
    expect(heading()).toContain(NAMES.a);
    await open('b');
    await open('a');
    await press('3');
    expect((await question())?.textContent).toContain(NOT_CALLED.title.replace('{name}', NAMES.a));
  });

  it('opens the next lead at once, and leaves the one being saved off the list', async () => {
    await mount(calling());
    await pick();
    expect(heading()).toContain(NAMES.b);
    expect(row('a')).toBe(host);
    // Undo opens it again, in its place.
    await click(button(en.calling.lastCall.undo));
    expect(heading()).toContain(NAMES.a);
    expect(row('a')).not.toBe(host);
  });

  it('leaves the keyboard in the search of a caller who types there as the next lead opens', async () => {
    await mount(calling());
    await pick();
    expect(heading()).toContain(NAMES.b);
    expect(document.activeElement?.closest('h1')).not.toBeNull();
    holdLeads();
    await press('n');
    const box = host.querySelector<HTMLInputElement>('input[type="search"]');
    box?.focus();
    await last('loadLeadPage').ok(lead('c'));
    expect(heading()).toContain(NAMES.c);
    expect(document.activeElement).toBe(box);
  });

  it('works without the keys once they are turned off, and keeps that in the browser', async () => {
    await mount(calling());
    const tick = host.querySelector<HTMLElement>('input[type="checkbox"]');
    await click(tick ?? host);
    await press('3');
    await press('n');
    await press('d');
    expect(heading()).toContain(NAMES.a);
    expect(calls('dialCall')).toHaveLength(0);
    // The outcome itself still saves.
    await click(button('Not reachable'));
    await answer(NOT_CALLED.save);
    expect(heading()).toContain(NAMES.b);
    window.localStorage.clear();
  });

  it.each([
    ['names the company on each lead while several are viewed', undefined, true],
    ["leaves it out of one company's own list", 1, false],
  ])('%s', async (_, entityId, named) => {
    await mount(
      <CallingScreen
        initialQueue={queue}
        initialLead={null}
        companies={companies}
        severalCompanies
        {...(entityId === undefined ? {} : { member: { callerId: id('e001'), entityId } })}
      />,
    );
    expect(row('b').textContent.includes(companies[1])).toBe(named);
  });

  it('says there is nobody left to call after the last one', async () => {
    const one = { ...queue, items: [queueItem('a')], counts: { now: 1, later: 0 } };
    atOnce.set('listCallQueue', () => ({ ...one, items: [], counts: { now: 0, later: 0 } }));
    await mount(
      <CallingScreen
        initialQueue={one}
        initialLead={lead('a')}
        companies={companies}
        severalCompanies={false}
      />,
    );
    await pick();
    expect(text()).toContain(en.calling.done.title);
  });
});

describe('Converting, a quote in place', () => {
  it('keeps the keyboard’s place as the quote opens and closes', async () => {
    await mount(converting());
    const make = button(en.leadPage.actions.quote);
    make.focus();
    await click(make);
    const back = button(en.leadPage.closeQuote);
    expect(document.activeElement).toBe(back);
    await click(back);
    expect(document.activeElement).toBe(button(en.leadPage.actions.quote));
  });
});

describe('Converting, a lead on its way', () => {
  it('holds a result, with its Undo, while another part and another lead open', async () => {
    await mount(converting());
    await press('l');
    await pick();
    await press('s');
    await open('b');
    expect(calls('logCall')).toHaveLength(0);
    await click(button(en.calling.lastCall.undo));
    expect(heading()).toContain(NAMES.a);
    await sendNow();
    expect(calls('logCall')).toHaveLength(0);
  });

  it('opens on the part last asked for', async () => {
    await mount(converting());
    holdLeads();
    const [callBack, size] = buttons().filter(
      (b) => b.closest('li') !== null && b.textContent.includes(NAMES.b),
    );
    if (callBack === undefined || size === undefined) throw new Error('two rows');
    await click(callBack);
    await click(size);
    expect(calls('loadLeadPage')).toHaveLength(1);
    await arrive('b');
    expect(host.querySelector('nav a[aria-current]')?.textContent).toContain(en.leadPage.tab.size);
  });

  it.each([
    ['at once', true],
    ['after the question', false],
  ])('keeps the keyboard with the outcomes whose button saved %s', async (_, called) => {
    // Everything stands in sight, as far as this page without a layout can say.
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
      new DOMRect(0, 0, 9, 9),
    ] as unknown as DOMRectList);
    atOnce.set('dialReadiness', () => NO_LINE);
    await mount(converting());
    await press('l');
    if (called) {
      await press('d');
      await last('dialNumber').ok({ e164: '+919800000191', dialledAt: NOW });
    }
    const pressed = button('Not reachable');
    pressed.focus();
    await click(pressed);
    if (!called) await answer(NOT_CALLED.save);
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(button('Not reachable').disabled).toBe(true);
    expect(document.activeElement).toBe(button('Not reachable').closest('ul'));
  });

  it('keeps the lead open once its call is saved', async () => {
    await mount(converting());
    await press('l');
    await pick();
    await sendNow();
    await last('logCall').ok(SAVED);
    expect(heading()).toContain(NAMES.a);
  });
});

// An Executive changed the call results while the caller had the lead open: the result that was
// pressed is no longer there. Its key may now stand for another one, which is never saved for it.
describe.each(screens)('$name, call results changed meanwhile', ({ start, toOutcomes }) => {
  /** The lead as it is read again, with another result under the key. */
  const newList = (): LeadPageDto => {
    const [old] = lead('a').dispositions;
    if (old === undefined) throw new Error('no call result');
    return {
      ...lead('a'),
      dispositions: [{ ...old, id: id('e009'), code: 'switched_off', label: 'Phone switched off' }],
    };
  };
  /** Calling left the lead at the press, so the caller goes back to it. */
  const back = async () => {
    if (heading()?.includes(NAMES.a) !== true) await open('a');
  };

  it('brings the new list, and saves nothing until the caller chooses again', async () => {
    await start();
    await toOutcomes();
    await pick();
    await sendNow();
    expect(last('logCall').input).toMatchObject({ dispositionId: id('e003') });
    atOnce.set('loadLeadPage', newList);
    await last('logCall').refuse('disposition_not_offered');
    await back();
    expect(text()).toContain(en.errors.disposition_not_offered);
    expect(button('Phone switched off').disabled).toBe(false);
    expect(buttons().some((b) => b.textContent.includes('Not reachable'))).toBe(false);
    expect(calls('logCall')).toHaveLength(1);

    await press('3');
    await sendNow();
    expect(calls('logCall')).toHaveLength(2);
    expect(last('logCall').input).toMatchObject({ dispositionId: id('e009') });
  });

  it('closes the detail asked for a result that is gone', async () => {
    await start();
    await toOutcomes();
    await press('5');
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
    atOnce.set('loadLeadPage', newList);
    await last('logCall').refuse('disposition_not_offered');
    expect(dialog()).toBeNull();
    expect(text()).toContain(en.errors.disposition_not_offered);
    expect(button('Phone switched off').disabled).toBe(false);
  });
});

describe.each(screens)('$name, a number that changed meanwhile', ({ start }) => {
  it('calls the number the page showed, and says when it is another one', async () => {
    const { bar, plan } = en.calling;
    const ends = (last4: string) => plan.numberEnds.replace('{last4}', last4);
    await start();
    expect(text()).toContain(ends('0191'));
    await press('d');
    expect(last('dialCall').input).toMatchObject({ seen: { phoneLast4: '0191' } });
    // The lead is read again by itself, and its answer is on its way.
    holdLeads();
    await last('dialCall').refuse('changed_since_read', {
      asRead: { changed: ['phoneLast4'], now: { phoneLast4: '7702' }, by: null, at: null },
    });
    for (const words of [bar.numberChanged, bar.numberChangedNote]) expect(text()).toContain(words);
    for (const last4 of ['0191', '7702']) {
      expect(text()).toContain(bar.numberEnding.replace('{last4}', last4));
    }
    expect(text()).toContain(ends('7702'));
    expect(text()).not.toContain(en.errors.changed_since_read);

    // What was said stays when the lead comes in with its new number, and is what Call sends.
    await last('loadLeadPage').ok({ ...lead('a'), phoneLast4: '7702' });
    expect(text()).toContain(bar.numberChanged);
    await press('d');
    expect(calls('dialCall')).toHaveLength(2);
    expect(last('dialCall').input).toMatchObject({ seen: { phoneLast4: '7702' } });
    await last('dialCall').ok({ kind: 'placed', call: placed('a') });
    expect(text()).not.toContain(bar.numberChanged);
  });
});

/** A call whose result hands the lead to a Lead Converter. */
const QUALIFIED = { ...SAVED, nextAction: 'qualified', call: { id: id('b0aa') } };
const HOLDER = 'Meera Soni';
const handedOn = en.calling.logged.handedOn.replace('{person}', HOLDER);

describe('a lead that a call result hands on', () => {
  /** The name is asked for a moment after the save, and again while there is none. */
  const later = (ms: number) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const save = async (toOutcomes: () => Promise<void>) => {
    await toOutcomes();
    await pick();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await sendNow();
  };

  it('Calling: opens the next lead, and says who has the customer once it is so', async () => {
    await mount(calling());
    await save(() => Promise.resolve());
    const read = calls('loadLeadPage').length;
    atOnce.set('customerHolder', () => ({ name: null }));
    await last('logCall').ok(QUALIFIED);
    expect(heading()).toContain(NAMES.b);
    expect(text()).toContain(en.calling.logged.qualified);
    await later(500);
    expect(last('customerHolder').input).toEqual({ entityId: 1, accountId: id('d00a') });
    atOnce.set('customerHolder', () => ({ name: HOLDER }));
    await later(1_000);
    expect(text()).toContain(handedOn);
    // The lead that went is not read again, so nothing says that it is not found.
    expect(calls('loadLeadPage')).toHaveLength(read);
    expect(calls('recheckLeadPage')).toHaveLength(0);
    // Answered once, it is not asked again.
    const asks = calls('customerHolder').length;
    await later(60_000);
    expect(calls('customerHolder')).toHaveLength(asks);
  });

  it('Converting: opens the next thing to do once the lead is a colleague’s', async () => {
    await mount(converting());
    await save(() => press('l'));
    atOnce.set('customerHolder', () => ({ name: HOLDER }));
    // The first read comes before the handover, and the lead stays.
    await last('logCall').ok(QUALIFIED);
    expect(heading()).toContain(NAMES.a);
    await later(500);
    expect(text()).toContain(handedOn);
    await last('recheckLeadPage').refuse('lead_missing');
    await later(100);
    expect(heading()).toContain(NAMES.b);
    expect(text()).not.toContain(en.errors.lead_missing);
    expect(text()).toContain(handedOn);
  });

  it('Converting: says so of a lead that went without the person’s doing', async () => {
    await mount(converting());
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await settled();
    });
    await last('recheckLeadPage').refuse('lead_missing');
    expect(heading()).toContain(NAMES.a);
    expect(text()).toContain(en.errors.lead_missing);
  });
});
