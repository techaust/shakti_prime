// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { NoticeView } from '../../actions/notifications';
import { mount, settled, unmount } from '../../testing/mount';
import { NotificationPanel } from './notification-panel';

// What the notification centre says of a visit whose customer has to be called, when more than one
// person of theirs was told of it (docs/runs/phase7/fu-told-whatsapp.md).

const actions = vi.hoisted(() => ({
  listNotices: vi.fn(),
  markAllNoticesRead: vi.fn(),
  markNoticesRead: vi.fn(),
}));
vi.mock('../../actions/notifications', () => actions);
vi.mock('../../actions/projects', () => ({ dismissLateStep: vi.fn() }));
vi.mock('./push-toggle', () => ({ PushToggle: () => null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const notice = (type: NoticeView['type'], n: number, othersTold: number | null): NoticeView => ({
  id: `01990000-0000-7000-8000-00000000ce0${String(n)}`,
  entityId: 1,
  type,
  subjectType: 'project',
  subjectId: '01990000-0000-7000-8000-00000000ce10',
  accountId: null,
  opportunityId: null,
  quoteId: null,
  orderNo: null,
  customerName: null,
  quoteNo: null,
  feedback: null,
  projectId: null,
  projectNo: 'PRJ/0001',
  alertOpen: null,
  othersTold,
  agentLine: null,
  createdAt: '2026-12-01T05:00:00.000Z',
  readAt: null,
});

afterEach(unmount);

it('says who else knew of the visit, in the words of its kind, and nothing where nobody did', async () => {
  actions.listNotices.mockResolvedValue({
    ok: true,
    data: {
      items: [
        notice('visit_cancel_not_told', 1, 1),
        notice('visit_time_not_told', 2, 2),
        notice('visit_cancel_not_told', 3, null),
      ],
      nextCursor: null,
    },
  });
  await mount(
    <NotificationPanel open onOpenChange={vi.fn()} onUnreadChange={vi.fn()} pushKey={null} />,
  );
  await settled();
  const [cancelled, moved, alone] = [...document.querySelectorAll('li')].map(
    (row) => row.textContent,
  );
  expect(cancelled).toContain(
    'The customer and one more person knew of this visit. Make sure each of them hears that it is cancelled.',
  );
  expect(moved).toContain(
    'The customer and 2 more people knew of this visit. Make sure each of them hears when it is now.',
  );
  expect(alone).toContain('Call a customer about a cancelled visit');
  expect(alone).not.toContain('knew of this visit');
});
