// @vitest-environment jsdom
import { CustomerHeaderDto } from '@shakti/contracts';
import { Dialog, DialogContent, DialogTitle } from '@shakti/ui';
import type * as Kit from '@shakti/ui';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { button, click, mount, settled, unmount } from '../../testing/mount';
import { leadFixture } from '../leads/lead-fixture';

// What comes later on a customer's page (docs/runs/phase7/vs-leads.md, "Room on Calling"): the
// dialogs that a press opens, and the chats under the history, while their code is on its way and
// with no signal.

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
  listTimeline: vi.fn(),
  loadAccount360: () => Promise.resolve({ ok: true, data: { sites: [] } }),
}));
vi.mock('../../actions/quotes', () => ({}));
vi.mock('../inventory/raise-claim-dialog', () => ({
  RaiseClaimDialog: ({
    onClose,
    returnFocusTo,
  }: Pick<ComponentProps<typeof Kit.DialogContent>, 'returnFocusTo'> & { onClose: () => void }) => (
    <Dialog open onOpenChange={onClose}>
      <DialogContent closeLabel={en.common.close} returnFocusTo={returnFocusTo}>
        <DialogTitle>a claim</DialogTitle>
      </DialogContent>
    </Dialog>
  ),
}));
vi.mock('../../screens/messaging/whatsapp-chats', () => ({
  // The page reads the name once its code has come.
  get WhatsAppChats() {
    if (signal.chatsLost) throw new Error('no signal');
    return () => 'the chats';
  },
}));

const { CustomerScreen } = await import('./customer-screen');
const { HistoryView } = await import('./history-view');

const CLAIM = en.customerPage.actions.claim;
const { accountId } = leadFixture();
/** A customer of the reader who can only start a warranty claim, so that is the page's button. */
const header = CustomerHeaderDto.parse({
  accountId,
  entityId: 1,
  otherEntityIds: [],
  name: 'Ramesh Choudhary',
  type: 'farm',
  village: null,
  owner: null,
  open: null,
  openCount: 0,
  callBlock: null,
  callLeadId: null,
  erasureWaits: false,
  canEdit: false,
  canWorkLeads: false,
  canSetTier: false,
  canChangeDealer: false,
  canManageTags: false,
  canArchiveGroupTags: false,
  readsLeads: false,
  canQuote: false,
  canOrder: false,
});

const show = () =>
  mount(
    <CustomerScreen
      header={header}
      view="history"
      companies={{ 1: 'A company' }}
      showCompany={false}
      rights={{ papers: false, claim: true, newLead: false }}
      proofLimit={undefined}
    >
      <HistoryView initial={{ items: [], nextCursor: null }} input={{ entityId: 1, accountId }} />
    </CustomerScreen>,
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
  it('opens once it has come, with the keyboard at its button meanwhile and after', async () => {
    const { code, come } = held();
    signal.press = code;
    await show();
    await click(button(CLAIM));
    await settled();
    expect(document.activeElement).toBe(button(CLAIM));
    expect(dialogs()).toHaveLength(0);
    come();
    await dialog('a claim');
    const cross = document.querySelector<HTMLElement>(`[aria-label="${en.common.close}"]`);
    if (cross === null) throw new Error('no cross on the dialog');
    await click(cross);
    await until(() => {
      expect(dialogs()).toHaveLength(0);
      expect(document.activeElement).toBe(button(CLAIM));
    });
  });

  it('says so with no signal, and comes with the next press', async () => {
    const { code, fail } = held();
    signal.press = code;
    await show();
    await click(button(CLAIM));
    fail();
    await settled();
    expect(said.error).toHaveBeenCalledExactlyOnceWith(en.common.openFailed);
    expect(dialogs()).toHaveLength(0);
    signal.press = Promise.resolve();
    await click(button(CLAIM));
    await dialog('a claim');
  });
});

describe('the chats under the history', () => {
  it('stand there for whoever reads no lead: the part itself says what they see', async () => {
    await show();
    await until(() => {
      expect(text()).toContain('the chats');
    });
  });

  it('say so when they cannot come, beside the rest of the page, and come with Try again', async () => {
    signal.chatsLost = true;
    await show();
    await settled();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(en.common.openFailed);
    expect(text()).toContain(header.name);
    signal.chatsLost = false;
    await click(button(en.signal.retry));
    await settled();
    expect(text()).toContain('the chats');
    expect(document.querySelector('[role="alert"]')).toBeNull();
  });
});
