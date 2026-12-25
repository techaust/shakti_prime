// @vitest-environment jsdom
import type { CallQueueItemDto, ConvertingBoardDto } from '@shakti/contracts';
import type * as Kit from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { acted, button, click, mount, settled, unmount } from '../../testing/mount';
import { leadFixture } from '../leads/lead-fixture';

// What comes with its press on Calling and Converting (docs/runs/phase7/vs-leads.md, "Room on
// Calling"): the questions under More and the list of the keys, while their code is on its way and
// with no signal.

const { signal, said, answers, action } = vi.hoisted(() => {
  const given = new Map<string, unknown>();
  return {
    /** How the code asked for by a press arrives: at once, when the test says so, or never. */
    signal: { until: Promise.resolve(), keys: Promise.resolve() },
    said: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
    /** What an action answers; one without an answer here never gets one. */
    answers: given,
    action: (name: string) => () =>
      given.has(name)
        ? Promise.resolve({ ok: true, data: given.get(name) })
        : new Promise(() => undefined),
  };
});
vi.mock('@shakti/ui', async (original) => {
  const kit = await original<typeof Kit>();
  return {
    ...kit,
    toast: said,
    useDeferredPart: <T,>(load: () => Promise<T>) =>
      kit.useDeferredPart(async () => {
        await signal.until;
        return load();
      }),
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/calling',
}));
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
vi.mock('../../actions/crm', () => ({
  loadAccount360: action('loadAccount360'),
  withdrawConsent: action('withdrawConsent'),
  nurtureOpportunity: action('nurtureOpportunity'),
}));
vi.mock('./calling-details', () => ({ CallingDetails: () => null }));
vi.mock('../leads/lead-body', () => ({ LeadBody: () => null }));
vi.mock('../converting/keys-help', async (original) => {
  await signal.keys;
  return original();
});

const { CallingScreen } = await import('./calling-screen');
const { ConvertingScreen } = await import('../converting/converting-screen');

const NOW = '2030-03-05T10:00:00.000Z';
const id = (tail: string) => `01990000-0000-7000-8000-00000000${tail}`;
const [FIRST, SECOND] = ['Dhanna Ram Bairwa', 'Hari Singh Shekhawat'] as const;
const lead = (customerName: string) =>
  leadFixture({
    opportunityId: id(customerName === FIRST ? 'c001' : 'c002'),
    customerName,
  });
const item = (customerName: string): CallQueueItemDto => ({
  opportunityId: lead(customerName).opportunityId,
  entityId: 1,
  accountId: id('d001'),
  customerName,
  village: null,
  phoneLast4: '0191',
  segment: 'residential_rooftop',
  stageName: 'New',
  state: 'open',
  score: 40,
  createdAt: NOW,
  reason: 'to_call' as CallQueueItemDto['reason'],
  dueAt: null,
  attempts: 0,
  lastCallAt: null,
  consentWithdrawn: false,
});
const calling = (
  <CallingScreen
    initialQueue={{
      items: [item(FIRST), item(SECOND)],
      nextCursor: null,
      asOf: NOW,
      counts: { now: 2, later: 0 },
    }}
    initialLead={lead(FIRST)}
    companies={{ 1: 'Shakti Supreme' }}
    severalCompanies={false}
  />
);
const board: ConvertingBoardDto = { asOf: NOW, truncated: false, leads: [], actions: [] };

/** Code that comes when the test says so. */
function held() {
  let come: () => void = () => undefined;
  let fail: () => void = () => undefined;
  const until = new Promise<void>((resolve, reject) => {
    come = resolve;
    fail = () => {
      reject(new Error('no signal'));
    };
  });
  return { until, come, fail };
}

const dialogs = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
const more = (name = FIRST) => {
  const label = en.leadPage.actions.more.replace('{name}', name);
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error('no More');
  return found;
};
/** Chooses an entry of More, as a pointer does. */
async function choose(entry: string): Promise<void> {
  await click(more());
  const found = await vi.waitFor(() => {
    const one = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (e) => e.textContent === entry,
    );
    if (one === undefined) throw new Error(`no entry ${entry}`);
    return one;
  });
  await click(found);
  await settled();
}
/** The one question that is open, once its own code is here too. */
const question = (title: string) =>
  vi.waitFor(async () => {
    await settled();
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0]?.textContent).toContain(title.replace('{name}', FIRST));
    return dialogs()[0];
  });
const press = (key: string) =>
  acted(() => {
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

const stop = en.leadPage.stopCalls;

beforeEach(() => {
  signal.until = Promise.resolve();
  answers.clear();
  answers.set('loadAccount360', { consents: [] });
  answers.set('listCallQueue', {
    items: [item(SECOND)],
    nextCursor: null,
    asOf: NOW,
    counts: { now: 1, later: 0 },
  });
  answers.set('loadLeadPage', lead(SECOND));
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('a question under More, on its way', () => {
  it('opens once it has come, with More waiting and the keyboard in its place meanwhile', async () => {
    const { until, come } = held();
    signal.until = until;
    await mount(calling);
    await choose(en.calling.stopCalls);
    expect(dialogs()).toHaveLength(0);
    expect(more().getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(more());
    come();
    await question(stop.title);
    expect(more().getAttribute('aria-busy')).toBeNull();
  });

  it('says so with no signal, keeps the lead, and comes with the next press', async () => {
    const { until, fail } = held();
    signal.until = until;
    await mount(calling);
    await choose(en.leadPage.actions.later);
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    expect(dialogs()).toHaveLength(0);
    expect(document.querySelector('h1')?.textContent).toBe(FIRST);
    signal.until = Promise.resolve();
    await choose(en.leadPage.actions.later);
    await vi.waitFor(async () => {
      await settled();
      expect(dialogs()).toHaveLength(1);
    });
  });

  it('is asked about no other lead that opened meanwhile, nor later on its own', async () => {
    const { until, come } = held();
    signal.until = until;
    await mount(calling);
    await choose(en.calling.stopCalls);
    await press('n');
    await settled();
    expect(document.querySelector('h1')?.textContent).toBe(SECOND);
    come();
    await settled();
    expect(dialogs()).toHaveLength(0);
    answers.set('loadLeadPage', lead(FIRST));
    await click(button(FIRST));
    await settled();
    expect(document.querySelector('h1')?.textContent).toBe(FIRST);
    expect(dialogs()).toHaveLength(0);
  });
});

describe('a customer who asked for no more calls', () => {
  it('with no agreement on record leads to closing the lead', async () => {
    await mount(calling);
    await choose(en.calling.stopCalls);
    const open = await question(stop.title);
    await vi.waitFor(async () => {
      await settled();
      expect(open?.textContent).toContain(stop.lose);
    });
    await click(button(stop.lose));
    await question(en.leadBoard.loseDialog.title);
  });

  it('with one on record ends it, reads the lead again and asks to close it', async () => {
    answers.set('loadAccount360', {
      consents: [{ id: id('b001'), channel: 'call', withdrawnAt: null }],
    });
    answers.set('withdrawConsent', {});
    answers.set('loadLeadPage', lead(FIRST));
    await mount(calling);
    await choose(en.calling.stopCalls);
    await question(stop.title);
    await vi.waitFor(async () => {
      await settled();
      await click(button(stop.confirm));
      expect(said.success).toHaveBeenCalledWith(stop.done.replace('{name}', FIRST));
    });
    await question(en.leadBoard.loseDialog.title);
  });
});

describe('the list of the keys, on its way', () => {
  it('opens by “?” pressed before it came', async () => {
    const { until, come } = held();
    signal.keys = until;
    await mount(
      <ConvertingScreen
        initialBoard={board}
        initialLead={lead(FIRST)}
        companies={{ 1: 'Shakti Supreme' }}
        severalCompanies={false}
      />,
    );
    await press('?');
    expect(document.querySelector('details')).toBeNull();
    come();
    await vi.waitFor(async () => {
      await settled();
      expect(document.querySelector('details')?.open).toBe(true);
    });
  });
});
