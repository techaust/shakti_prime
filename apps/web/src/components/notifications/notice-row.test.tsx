// @vitest-environment jsdom
import { NextIntlClientProvider } from 'next-intl';
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { ActionResult } from '../../actions/result';
import type { NoticeView } from '../../actions/notifications';

// A late step answered in the notification centre: whoever is second is told so, and the question
// goes with its buttons (docs/runs/phase7/vs-shell-panels.md, D4).

const answer = vi.hoisted(() => vi.fn<() => Promise<ActionResult<unknown>>>());
vi.mock('../../actions/projects', () => ({ dismissLateStep: answer }));
vi.mock('../../actions/notifications', () => ({ markNoticesRead: vi.fn() }));

const { NoticeRow } = await import('./notice-row');

const NOTICE: NoticeView = {
  id: '01990000-0000-7000-8000-000000000001',
  entityId: 1,
  type: 'project_step_late',
  subjectType: 'project_sla_alert',
  subjectId: '01990000-0000-7000-8000-000000000002',
  accountId: null,
  opportunityId: null,
  quoteId: null,
  customerName: 'Shree Traders',
  quoteNo: null,
  orderNo: null,
  left: null,
  phone: null,
  feedback: null,
  agent: null,
  actionType: null,
  companyName: null,
  projectId: '01990000-0000-7000-8000-000000000003',
  projectNo: 'SS/PRJ/2026-27/0007',
  dispatchNo: null,
  poNo: null,
  vendorName: null,
  alertOpen: true,
  createdAt: '2026-12-24T10:00:00.000Z',
  readAt: '2026-12-24T11:00:00.000Z',
  agentLine: null,
};

function Centre() {
  const [notice, setNotice] = useState(NOTICE);
  return (
    <ul>
      <NoticeRow
        notice={notice}
        company="Shakti Supreme"
        onOpen={() => undefined}
        onRead={() => undefined}
        onAnswered={() => {
          setNotice((n) => ({ ...n, alertOpen: false }));
        }}
      />
    </ul>
  );
}

let root: Root;
let page: HTMLElement;
const button = (words: string) =>
  [...page.querySelectorAll('button')].find((b) => b.textContent.includes(words));

async function press(words: string) {
  const pressed = button(words);
  pressed?.focus();
  await act(async () => {
    pressed?.click();
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
  });
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  await act(async () => {
    root.render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <Centre />
      </NextIntlClientProvider>,
    );
    await Promise.resolve();
  });
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
    await Promise.resolve();
  });
  page.remove();
  answer.mockReset();
});

describe('what a notice is about', () => {
  it('is whose lost phone is being emptied and who asked, with the way to its entry', async () => {
    const phoneId = '01990000-0000-7000-8000-000000000009';
    await act(async () => {
      root.render(
        <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
          <NoticeRow
            notice={{
              ...NOTICE,
              type: 'phone_being_emptied',
              subjectType: 'mobile_device',
              subjectId: phoneId,
              customerName: null,
              projectId: null,
              projectNo: null,
              alertOpen: null,
              phone: { person: 'Naveen Rao', askedBy: 'Gauri Mehta' },
            }}
            company="Shakti Supreme"
            onOpen={() => undefined}
            onRead={() => undefined}
            onAnswered={() => undefined}
          />
        </NextIntlClientProvider>,
      );
      await Promise.resolve();
    });
    expect(page.textContent).toContain('The phone of Naveen Rao, asked by Gauri Mehta.');
    expect(page.querySelector('a')?.getAttribute('href')).toBe(
      `/admin/privacy/incidents?company=1&phone=${phoneId}`,
    );
  });
});

describe('the question of a late step', () => {
  it('goes when somebody else answered first, and the row says so (D4)', async () => {
    answer.mockResolvedValue({ ok: false, error: 'sla_alert_dismissed' });
    expect(page.textContent).toContain(en.notifications.lateQuestion);
    await press(en.notifications.lateInHand);
    expect(page.querySelector('[role="alert"]')?.textContent).toBe(en.errors.sla_alert_dismissed);
    expect(page.textContent).not.toContain(en.notifications.lateQuestion);
    expect(button(en.notifications.lateNotLate)).toBeUndefined();
    // The buttons went; the keyboard's place is the notice.
    expect(document.activeElement).toBe(page.querySelector('a'));
  });

  it('stays after any other failure, to be answered again', async () => {
    answer.mockResolvedValue({ ok: false, error: 'connection_lost' });
    await press(en.notifications.lateInHand);
    expect(page.querySelector('[role="alert"]')).not.toBeNull();
    expect(button(en.notifications.lateInHand)).toBeDefined();
  });
});
