// @vitest-environment jsdom
import { NextIntlClientProvider, type IntlError } from 'next-intl';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../messages/en.json';
import type { HelpView } from '../actions/help';
import type { NoticeViewPage } from '../actions/notifications';
import type { ActionResult } from '../actions/result';
import { scopeWords } from './client-messages';
import { panelWords } from './panel-words';

// Help and the notices with the words that a staff page has and no others: what they say before
// their answer, and when it does not come, are the page's words; the rest comes with the answer
// (docs/runs/phase7/vs-shell-panels.md, W5).

const help = vi.hoisted(() => vi.fn<() => Promise<ActionResult<unknown>>>());
const notices = vi.hoisted(() => vi.fn<() => Promise<ActionResult<unknown>>>());
vi.mock('../actions/help', () => ({
  loadHelp: help,
  requestGuide: vi.fn(),
  sendFeedback: vi.fn(),
}));
vi.mock('../actions/notifications', () => ({
  listNotices: notices,
  markAllNoticesRead: vi.fn(),
  markNoticesRead: vi.fn(),
}));
vi.mock('../actions/projects', () => ({ dismissLateStep: vi.fn() }));
vi.mock('../actions/files', () => ({}));
vi.mock('next/navigation', () => ({
  usePathname: () => '/leads',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  unstable_rethrow: () => undefined,
}));

const { HelpPanel } = await import('../components/help/help-panel');
const { NotificationPanel } = await import('../components/notifications/notification-panel');

const HELP: HelpView = {
  screen: 'leads',
  title: 'Leads',
  blocks: [],
  guide: true,
  words: panelWords('help'),
};
const NOTICES: NoticeViewPage = {
  items: [
    {
      id: '01990000-0000-7000-8000-000000000001',
      entityId: 1,
      type: 'call_due',
      subjectType: 'opportunity',
      subjectId: '01990000-0000-7000-8000-000000000002',
      customerName: 'Shree Traders',
      createdAt: '2026-12-24T10:00:00.000Z',
      readAt: null,
      feedback: null,
      agentLine: null,
      projectNo: null,
      dispatchNo: null,
      poNo: null,
      orderNo: null,
      quoteNo: null,
      vendorName: null,
    } as unknown as NoticeViewPage['items'][number],
  ],
  nextCursor: 'more',
  empty: null,
  words: panelWords('notifications'),
};

const panels: Record<
  string,
  { panel: ReactNode; answer: typeof help; data: unknown; says: string[] }
> = {
  help: {
    panel: <HelpPanel open onOpenChange={() => undefined} returnFocusTo={() => []} />,
    answer: help,
    data: HELP,
    says: [en.help.guideHeading, en.help.prepareGuide, en.help.feedbackIntro],
  },
  notifications: {
    panel: (
      <NotificationPanel
        open
        onOpenChange={() => undefined}
        onUnreadChange={() => undefined}
        companies={[]}
        returnFocusTo={() => []}
      />
    ),
    answer: notices,
    data: NOTICES,
    says: [
      en.notifications.types.call_due,
      en.notifications.loadMore,
      en.notifications.openSettings,
    ],
  },
};

let root: Root;
let missing: string[];

async function show(panel: ReactNode) {
  await act(async () => {
    root.render(
      <NextIntlClientProvider
        locale="en"
        messages={scopeWords(en, 'bos')}
        timeZone="Asia/Kolkata"
        onError={(error: IntlError) => missing.push(error.message)}
      >
        {panel}
      </NextIntlClientProvider>,
    );
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  missing = [];
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe.each(['help', 'notifications'] as const)('the panel of %s', (name) => {
  const { panel, answer, data, says } = panels[name] as (typeof panels)[string];

  it('waits and fails with the words of the page alone', async () => {
    answer.mockReturnValue(new Promise(() => undefined));
    await show(panel);
    expect(document.querySelector('[aria-busy="true"]')?.getAttribute('aria-label')).toBe(
      en[name].loading,
    );
    act(() => {
      root.unmount();
    });
    root = createRoot(document.body.appendChild(document.createElement('div')));
    answer.mockResolvedValue({ ok: false, error: 'internal' } as ActionResult<unknown>);
    await show(panel);
    expect(document.body.textContent).toContain(en[name].readFailed);
    expect(missing).toEqual([]);
  });

  it('says the rest with the words of its answer, which the page has not', async () => {
    answer.mockResolvedValue({ ok: true, data } as ActionResult<unknown>);
    await show(panel);
    for (const words of says) {
      expect(document.body.textContent).toContain(words);
      expect(JSON.stringify(scopeWords(en, 'bos'))).not.toContain(words);
    }
    expect(missing).toEqual([]);
  });
});
