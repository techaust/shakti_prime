// @vitest-environment jsdom
import type { AttendanceSiteDto } from '@shakti/contracts';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { boxOf, button, click, mount, typeIn, unmount } from '../../testing/mount';
import { OfficeForm } from './office-form';

const sent = vi.hoisted(() => vi.fn<(input: unknown, key: unknown) => Promise<unknown>>());
vi.mock('../../actions/attendance', () => ({ setAttendanceSite: sent }));
vi.mock('../shell/form-page', () => ({
  FormPage: ({ children, save }: { children: ReactNode; save: ReactNode }) => (
    <>
      {children}
      {save}
    </>
  ),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/hr/offices',
}));

const OFFICE: AttendanceSiteDto = {
  id: '00000000-0000-4000-8000-000000000031',
  entityId: 1,
  name: 'Test office',
  kind: 'office',
  lat: 12.5,
  lng: 77.25,
  radiusM: 150,
  archivedAt: null,
  updatedAt: '2026-01-01T00:00:00.000Z',
};
const WRONG = 'Give whole metres, from 10 to 5,000.';

window.scrollTo = vi.fn();
beforeEach(() => {
  sent.mockReset().mockResolvedValue({ ok: false, error: 'conflict' });
});
afterEach(unmount);

const nothing = () => undefined;
async function saveWith(typed: string) {
  await mount(
    <OfficeForm
      site={OFFICE}
      company={{ id: 1, name: 'Shakti Supreme' }}
      defaultRadius={200}
      back={{ href: '/hr/offices', label: 'Offices' }}
      onClose={nothing}
      onChangedMeanwhile={nothing}
      onSaved={nothing}
    />,
  );
  await typeIn(boxOf('office-within'), typed);
  await click(button(en.hr.attendance.offices.form.submit));
}

it.each(['', '1,5', '12.5', '9', '5001', '7000'])(
  'refuses "%s" metres in words and sends nothing',
  async (typed) => {
    await saveWith(typed);
    expect(document.body.textContent).toContain(WRONG);
    expect(boxOf('office-within').value).toBe(typed);
    expect(sent).not.toHaveBeenCalled();
  },
);

it.each([
  ['1,200', 1200],
  ['10', 10],
  ['5000', 5000],
])('takes "%s" metres', async (typed, radiusM) => {
  await saveWith(typed);
  expect(document.body.textContent).not.toContain(WRONG);
  expect(sent.mock.calls[0]?.[0]).toMatchObject({ radiusM });
});
