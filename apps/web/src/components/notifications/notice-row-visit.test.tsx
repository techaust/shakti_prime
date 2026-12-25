// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import type { NoticeView } from '../../actions/notifications';
import { mount, unmount } from '../../testing/mount';
import { NoticeRow } from './notice-row';

// What the notification centre says of a visit whose customer has to be called, when more than one
// person of theirs was told of it (docs/runs/phase7/fu-told-whatsapp.md).

vi.mock('../../actions/notifications', () => ({ markNoticesRead: vi.fn() }));
vi.mock('../../actions/projects', () => ({ dismissLateStep: vi.fn() }));

const notice = (type: NoticeView['type'], n: number, othersTold: number | null): NoticeView => ({
  id: `01990000-0000-7000-8000-00000000ce0${String(n)}`,
  entityId: 1,
  type,
  subjectType: 'project',
  subjectId: '01990000-0000-7000-8000-00000000ce10',
  accountId: null,
  opportunityId: null,
  quoteId: null,
  customerName: null,
  quoteNo: null,
  orderNo: null,
  left: null,
  feedback: null,
  agent: null,
  actionType: null,
  companyName: null,
  projectId: null,
  projectNo: 'PRJ/0001',
  dispatchNo: null,
  poNo: null,
  vendorName: null,
  alertOpen: null,
  othersTold,
  createdAt: '2026-12-01T05:00:00.000Z',
  readAt: null,
  agentLine: null,
});

afterEach(unmount);

it.each([
  [
    notice('visit_cancel_not_told', 1, 1),
    'The customer and one more person knew of this visit. Make sure each of them hears that it is cancelled.',
  ],
  [
    notice('visit_time_not_told', 2, 2),
    'The customer and 2 more people knew of this visit. Make sure each of them hears when it is now.',
  ],
  [notice('visit_cancel_not_told', 3, null), undefined],
])('says who else knew of the visit, in the words of its kind', async (shown, words) => {
  await mount(
    <ul>
      <NoticeRow
        notice={shown}
        company="Shakti Supreme"
        onOpen={vi.fn()}
        onRead={vi.fn()}
        onAnswered={vi.fn()}
      />
    </ul>,
  );
  const said = document.querySelector('li')?.textContent;
  expect(said).toContain('Project PRJ/0001');
  if (words === undefined) expect(said).not.toContain('knew of this visit');
  else expect(said).toContain(words);
});
