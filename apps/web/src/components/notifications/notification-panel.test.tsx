// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { NoticeView } from '../../actions/notifications';
import type { ActionResult } from '../../actions/result';

// The notification centre with a notice that is dealt with (docs/runs/phase7/fu-next-person.md, cut 1): it
// stays, says Done, is no longer new, and asks for nothing.

const served = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock('../../actions/notifications', () => ({
  listNotices: () => Promise.resolve({ ok: true, data: { items: served.items, nextCursor: null } }),
  markAllNoticesRead: (): Promise<ActionResult<{ read: number }>> =>
    Promise.resolve({ ok: true, data: { read: 1 } }),
  markNoticesRead: vi.fn(),
  pushBrowser: () => Promise.resolve({ ok: true, data: { subscribed: false } }),
}));
vi.mock('../../actions/projects', () => ({ dismissLateStep: vi.fn() }));

const { NotificationPanel } = await import('./notification-panel');

const notice = (n: number, some: Partial<NoticeView>): NoticeView => ({
  id: `01990000-0000-7000-8000-00000000000${String(n)}`,
  entityId: 1,
  type: 'lead_assigned',
  subjectType: 'opportunity',
  subjectId: '01990000-0000-7000-8000-000000000009',
  accountId: null,
  opportunityId: null,
  quoteId: null,
  customerName: null,
  quoteNo: null,
  orderNo: null,
  feedback: null,
  agent: null,
  actionType: null,
  companyName: null,
  projectId: null,
  projectNo: null,
  alertOpen: null,
  left: null,
  count: null,
  orderWaits: null,
  enquiry: null,
  createdAt: '2026-12-24T10:00:00.000Z',
  readAt: null,
  endedAt: null,
  agentLine: null,
  ...some,
});

let root: Root;
let host: HTMLElement;
async function open(items: NoticeView[]) {
  served.items = items;
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <NotificationPanel open onOpenChange={vi.fn()} onUnreadChange={vi.fn()} pushKey={null} />
      </NextIntlClientProvider>,
    );
    for (let i = 0; i < 30; i += 1) await Promise.resolve();
  });
  return [...document.querySelectorAll('li')];
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  host.remove();
});

const words = en.notifications;
const button = (within: ParentNode, label: string) =>
  [...within.querySelectorAll('button')].find((b) => b.textContent.includes(label));

describe('a notice whose matter was dealt with', () => {
  it('stays and says Done, beside one that still waits', async () => {
    const [waiting, done] = await open([
      notice(1, { count: 38, companyName: 'Shakti Supreme' }),
      notice(2, {
        type: 'project_step_late',
        endedAt: '2026-12-24T11:00:00.000Z',
        alertOpen: true,
      }),
    ]);
    expect(waiting?.textContent).toContain('38 leads were given to you');
    expect(waiting?.textContent).toContain('In Shakti Supreme');
    expect(waiting?.textContent).toContain(words.unread);
    expect(waiting?.textContent).not.toContain(words.done);
    expect(button(waiting ?? document, words.markRead)).toBeDefined();

    expect(done?.textContent).toContain(words.done);
    expect(done?.textContent).not.toContain(words.unread);
    // Nothing is asked for any more: not to mark it read, nor whether the step is late.
    expect(done?.querySelectorAll('button')).toHaveLength(0);
  });

  it('leaves nothing to mark as read when all are done', async () => {
    await open([notice(1, { endedAt: '2026-12-24T11:00:00.000Z' })]);
    expect(button(document, words.markAllRead)?.disabled).toBe(true);
  });
});
