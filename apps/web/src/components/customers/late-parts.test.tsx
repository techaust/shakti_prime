// @vitest-environment jsdom
import type { Account360Dto, AccountDuplicatesDto } from '@shakti/contracts';
import type * as Kit from '@shakti/ui';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { leadFixture } from '../leads/lead-fixture';

// What comes later on a customer's page (docs/runs/phase7/vs-leads.md, "Room on Calling"): the
// dialogs and the parts of a lead that a press opens, and the parts that stand on the page from the
// start, while their code is on its way and with no signal.

const { signal, said } = vi.hoisted(() => ({
  /** How the code of a part arrives: at once, when the test says so, or never. */
  signal: { press: Promise.resolve(), chatsLost: false },
  said: { success: vi.fn(), info: vi.fn(), error: vi.fn() },
}));
vi.mock('@shakti/ui', async (original) => {
  const kit = await original<typeof Kit>();
  return {
    ...kit,
    toast: said,
    useDeferredPart: <T,>(load: () => Promise<T>) =>
      kit.useDeferredPart(async () => {
        await signal.press;
        return load();
      }),
  };
});
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('../../actions/crm', () => ({
  addNote: vi.fn(),
  archiveTag: vi.fn(),
  cancelTask: vi.fn(),
  completeTask: vi.fn(),
  createTag: vi.fn(),
  createTask: vi.fn(),
  listTimeline: vi.fn(),
  loadAccount360: vi.fn(),
  recordConsent: vi.fn(),
  rescheduleTask: vi.fn(),
  tagLead: vi.fn(),
  untagLead: vi.fn(),
  updateAccount: vi.fn(),
  updateContact: vi.fn(),
  upsertSite: vi.fn(),
  withdrawConsent: vi.fn(),
}));
vi.mock('../../actions/files', () => ({ openFile: vi.fn() }));
vi.mock('../../actions/quotes', () => ({ listTierOptions: vi.fn(), setCustomerTier: vi.fn() }));
vi.mock('../sizing/sizing-panel', () => ({ SizingPanel: () => 'the sizes' }));
vi.mock('../leads/qualification-card', () => ({ QualificationCard: () => 'the details' }));
vi.mock('../inventory/raise-claim-dialog', () => ({
  RaiseClaimDialog: () => <div role="dialog">a claim</div>,
}));
vi.mock('../documents/customer-documents', () => ({ CustomerDocuments: () => null }));
vi.mock('../duplicates/account-duplicates', () => ({
  AccountDuplicates: () => 'the possible duplicates',
}));
vi.mock('../../screens/messaging/whatsapp-chats', () => ({
  // The page reads the name once its code has come.
  get WhatsAppChats() {
    if (signal.chatsLost) throw new Error('no signal');
    return () => 'the chats';
  },
}));

const { AccountScreen } = await import('./account-screen');

const words = en.customers;
const LEAD = leadFixture().opportunityId;
const view = {
  account: {
    id: leadFixture().accountId,
    name: 'A dealer',
    type: 'dealer',
    gstin: null,
    billingStateCode: null,
    tierId: null,
    tierName: null,
  },
  entityId: 1,
  otherEntityIds: [],
  ownerId: null,
  ownerName: null,
  canEdit: true,
  readsLeads: true,
  canWorkLeads: true,
  quotes: [],
  orders: [],
  ordersWithoutPrices: null,
  contacts: [],
  sites: [],
  consents: [],
  leads: [
    {
      id: LEAD,
      pipelineName: 'Farmer pumps',
      stageName: 'Qualified',
      state: 'open',
      ownerId: null,
      ownerName: null,
      updatedAt: '2030-03-05T10:00:00.000Z',
      tags: [],
      unreviewedSizings: [],
    },
  ],
  tasks: [],
  tags: [],
  timeline: { items: [], nextCursor: null },
} as unknown as Account360Dto;

const show = () =>
  mount(
    <AccountScreen
      initial={view}
      companies={{ 1: 'A company' }}
      canRaiseClaim
      duplicates={{ candidates: [{}], merges: [] } as unknown as AccountDuplicatesDto}
    />,
  );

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
const text = () => document.body.textContent;
const dialogs = () => [...document.querySelectorAll('[role="dialog"]')];
/** The one dialog that is open, once its code is here. */
const dialog = (title: string) =>
  until(() => {
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0]?.textContent).toContain(title);
  });
const waits = (name: string) => button(name).getAttribute('aria-busy') === 'true';

beforeEach(() => {
  signal.press = Promise.resolve();
  signal.chatsLost = false;
});
afterEach(async () => {
  await settled();
  await unmount();
  vi.clearAllMocks();
});

describe('a dialog of the customer’s page', () => {
  it('opens once it has come, with its button waiting and the keyboard there meanwhile', async () => {
    const { code, come } = held();
    signal.press = code;
    await show();
    await click(button(words.tasks.add));
    await settled();
    expect(waits(words.tasks.add)).toBe(true);
    expect(document.activeElement).toBe(button(words.tasks.add));
    expect(dialogs()).toHaveLength(0);
    come();
    await dialog(words.dialogs.taskTitle);
    expect(waits(words.tasks.add)).toBe(false);
  });

  it('says so with no signal, and comes with the next press', async () => {
    const { code, fail } = held();
    signal.press = code;
    await show();
    await click(button(words.timeline.addNote));
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    expect(dialogs()).toHaveLength(0);
    expect(waits(words.timeline.addNote)).toBe(false);
    signal.press = Promise.resolve();
    await click(button(words.timeline.addNote));
    await dialog(words.dialogs.noteTitle);
  });

  it('gives the keyboard back to its button once it is closed', async () => {
    await show();
    await click(button(words.timeline.addNote));
    await dialog(words.dialogs.noteTitle);
    const cross = document.querySelector<HTMLElement>(`[aria-label="${en.common.close}"]`);
    if (cross === null) throw new Error('no cross on the dialog');
    await click(cross);
    await until(() => {
      expect(dialogs()).toHaveLength(0);
      expect(document.activeElement).toBe(button(words.timeline.addNote));
    });
  });

  it('is the one pressed last, and only that one', async () => {
    const { code, come } = held();
    signal.press = code;
    await show();
    await click(button(words.tasks.add));
    await click(button(words.timeline.addNote));
    come();
    await dialog(words.dialogs.noteTitle);
  });
});

describe('the parts of a lead', () => {
  it('unfold as they come, both that were asked for, wherever the person is by then', async () => {
    const { code, come } = held();
    signal.press = code;
    await show();
    await click(button(words.leads.sizeLead));
    await click(button(en.qualification.show));
    expect(text()).not.toContain('the sizes');
    come();
    await until(() => {
      expect(text()).toContain('the sizes');
      expect(text()).toContain('the details');
    });
    expect(button(words.leads.hideSizing).getAttribute('aria-expanded')).toBe('true');
    await click(button(words.leads.hideSizing));
    expect(text()).not.toContain('the sizes');
  });

  it('say so with no signal, and unfold with the next press', async () => {
    const { code, fail } = held();
    signal.press = code;
    await show();
    await click(button(words.leads.sizeLead));
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    signal.press = Promise.resolve();
    await click(button(words.leads.sizeLead));
    await until(() => {
      expect(text()).toContain('the sizes');
    });
  });
});

describe('raising a warranty claim', () => {
  it('waits for its dialog, says so with no signal, and comes with the next press', async () => {
    const { code, fail } = held();
    signal.press = code;
    await show();
    await click(button(en.warranty.raise));
    expect(waits(en.warranty.raise)).toBe(true);
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    signal.press = Promise.resolve();
    await click(button(en.warranty.raise));
    await dialog('a claim');
  });
});

describe('a part that stands on the page from the start', () => {
  it('says so when it cannot come, beside the rest of the page, and comes with Try again', async () => {
    signal.chatsLost = true;
    await show();
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(en.common.openFailed);
    expect(text()).toContain('the possible duplicates');
    expect(text()).toContain('A dealer');
    signal.chatsLost = false;
    await click(button(en.signal.retry));
    await settled();
    expect(text()).toContain('the chats');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
