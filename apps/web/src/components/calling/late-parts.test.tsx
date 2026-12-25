// @vitest-environment jsdom
import type { CallQueueItemDto, ConvertingBoardDto } from '@shakti/contracts';
import type * as Kit from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import {
  acted,
  button,
  click,
  mount,
  press as pressOn,
  settled,
  unmount,
} from '../../testing/mount';
import { leadFixture } from '../leads/lead-fixture';
import type * as Entries from '../leads/lead-more-items';

// What comes with its press on Calling and Converting (docs/runs/phase7/vs-leads.md, "Room on
// Calling"): the questions under More and the list of the keys, while their code is on its way and
// with no signal.

const { signal, said, answers, action, lost } = vi.hoisted(() => {
  const given = new Map<string, unknown>();
  const waiting: (() => void)[] = [];
  return {
    /**
     * Loses the answers still awaited: React joins what is pending across roots, so one would stay
     * with the next test.
     */
    lost: () => {
      for (const lose of waiting.splice(0)) lose();
    },
    /** How the code asked for by a press arrives: at once, when the test says so, or never. */
    signal: { until: Promise.resolve(), keys: Promise.resolve(), entriesLost: false },
    said: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
    /** What an action answers; one without an answer here waits until the test is over. */
    answers: given,
    action: (name: string) => () =>
      given.has(name)
        ? Promise.resolve({ ok: true, data: given.get(name) })
        : new Promise((_, reject) => {
            waiting.push(() => {
              reject(new Error('the test is over'));
            });
          }),
  };
});
vi.mock('@shakti/ui', async (original) => {
  const kit = await original<typeof Kit>();
  // In place, as More says by itself that its entries did not come.
  Object.assign(kit.toast, said);
  return {
    ...kit,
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
  loseOpportunity: action('loseOpportunity'),
  nurtureOpportunity: action('nurtureOpportunity'),
}));
vi.mock('./calling-details', () => ({ CallingDetails: () => null }));
vi.mock('../leads/lead-body', () => ({ LeadBody: () => null }));
vi.mock('../leads/lead-more-items', async (original) => {
  const { LeadMoreItems } = await original<typeof Entries>();
  return {
    get LeadMoreItems() {
      if (signal.entriesLost) throw new Error('no signal');
      return LeadMoreItems;
    },
  };
});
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
// Named apart, since `errors-catalogue.test.ts` takes a `reason` written out for an error's.
const TO_CALL = 'to_call';
const item = (customerName: string): CallQueueItemDto => ({
  opportunityId: lead(customerName).opportunityId,
  entityId: 1,
  accountId: id('d001'),
  customerName,
  village: null,
  phoneLast4: '0191',
  onDnd: false,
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
  const code = new Promise<void>((resolve, reject) => {
    come = resolve;
    fail = () => {
      reject(new Error('no signal'));
    };
  });
  return { code, come, fail };
}

/** Tries again until what comes late is there. */
async function until<T>(look: () => T): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    await settled();
    try {
      return look();
    } catch (error) {
      if (tries > 80) throw error;
    }
  }
}

const dialogs = () => [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
const more = (name = FIRST) => {
  const label = en.leadPage.actions.more.replace('{name}', name);
  const found = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (found === null) throw new Error('no More');
  return found;
};
/** Chooses an entry of More, which a key opens. */
async function choose(entry: string): Promise<void> {
  more().focus();
  await pressOn('Enter');
  const found = await until(() => {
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
  until(() => {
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
  signal.entriesLost = false;
  answers.clear();
  answers.set('loadAccount360', { consents: [] });
  answers.set('listCallQueue', {
    items: [item(FIRST), item(SECOND)],
    nextCursor: null,
    asOf: NOW,
    counts: { now: 2, later: 0 },
  });
  answers.set('loadLeadPage', lead(SECOND));
});
afterEach(async () => {
  await acted(lost);
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('the entries of More', () => {
  it('say so with no signal, keep the keyboard’s place, and come with the next press', async () => {
    signal.entriesLost = true;
    await mount(calling);
    more().focus();
    await pressOn('Enter');
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.shell.moreFailed);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(more());
    signal.entriesLost = false;
    await choose(en.calling.skip);
    await until(() => {
      expect(document.querySelector('h1')?.textContent).toBe(SECOND);
    });
  });
});

describe('a question under More, on its way', () => {
  it('opens once it has come, with More waiting and the keyboard in its place meanwhile', async () => {
    const { code, come } = held();
    signal.until = code;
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
    const { code, fail } = held();
    signal.until = code;
    await mount(calling);
    await choose(en.leadPage.actions.later);
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    expect(dialogs()).toHaveLength(0);
    expect(document.querySelector('h1')?.textContent).toBe(FIRST);
    signal.until = Promise.resolve();
    await choose(en.leadPage.actions.later);
    await until(() => {
      expect(dialogs()).toHaveLength(1);
    });
  });

  it('is asked about no other lead that opened meanwhile, nor later on its own', async () => {
    const { code, come } = held();
    signal.until = code;
    await mount(calling);
    await choose(en.calling.stopCalls);
    await press('n');
    await settled();
    expect(document.querySelector('h1')?.textContent).toBe(SECOND);
    come();
    await settled();
    expect(dialogs()).toHaveLength(0);
    answers.set('loadLeadPage', lead(FIRST));
    const row = [...document.querySelectorAll<HTMLElement>('li button')].find((b) =>
      b.textContent.includes(FIRST),
    );
    await click(row ?? document.body);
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
    await until(() => {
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
    await until(() => button(stop.confirm));
    await until(() => {
      expect(button(stop.confirm).getAttribute('aria-busy')).toBeNull();
    });
    await click(button(stop.confirm));
    await until(() => {
      expect(said.success).toHaveBeenCalledWith(stop.done.replace('{name}', FIRST));
    });
    await question(en.leadBoard.loseDialog.title);
  });
});

describe('the list of the keys, on its way', () => {
  it('opens by “?” pressed before it came', async () => {
    const { code, come } = held();
    signal.keys = code;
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
    await until(() => {
      expect(document.querySelector('details')?.open).toBe(true);
    });
  });
});
