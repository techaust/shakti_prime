import type { EmployeeSheetDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { LeaveRequestFields } from './leave-request-form';
import { PersonScreen } from './person-screen';

vi.mock('../../actions/hr', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// A person's page and the fields of asking for leave, rendered with the catalogue: HR's "Ask for
// leave" stands on the page of a person on the staff, for a caller who may ask for someone else.
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const CASUAL = { id: '01990000-0000-7000-8000-00000000d501', name: 'Casual' };

const sheet = (active: boolean): EmployeeSheetDto => ({
  employee: {
    id: '01990000-0000-7000-8000-00000000d502',
    entityId: 1,
    userId: null,
    name: 'Mohan Lal',
    phone: null,
    managerId: null,
    shiftId: null,
    office: null,
    joinedOn: '2025-04-01',
    active,
    leftOn: active ? null : '2026-11-30',
  },
  phoneShown: false,
  managerName: null,
  shift: null,
  leaveTypes: [CASUAL],
  balances: [],
  requests: [],
  movements: [],
});

const page = (active: boolean, canEdit: boolean) =>
  render(
    <PersonScreen
      sheet={sheet(active)}
      companies={[{ id: 1, name: 'Company' }]}
      canEdit={canEdit}
    />,
  );
const ASK = /<button[^>]*>(?:<span[^>]*>)?Ask for leave</;

describe("asking for leave on a person's page", () => {
  it('is offered to HR for a person on the staff, one with no sign-in included', () => {
    expect(page(true, true)).toMatch(ASK);
  });

  it('is not offered for a person who has left, nor to anyone who may ask only for themselves', () => {
    expect(page(false, true)).not.toMatch(ASK);
    expect(page(true, false)).not.toMatch(ASK);
  });

  it('offers the leave types it is given and says which day is missing', () => {
    const html = render(
      <LeaveRequestFields types={[CASUAL]} missing="to" fieldError={() => undefined} />,
    );
    expect(html).toContain('>Casual</option>');
    expect(html.match(/Type a date as DD-MM-YYYY\./g)).toHaveLength(1);
  });
});
