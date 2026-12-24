import type { UnavailabilityDto } from '@shakti/contracts';
import type * as Ui from '@shakti/ui';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AwayPanel, RemoveDialog } from './away-panel';

vi.mock('../../actions/schedule', () => ({
  recordUnavailability: vi.fn(),
  removeUnavailability: vi.fn(),
}));

// The dialog's parts draw only inside an open dialog in a browser, so its words are drawn plain here.
vi.mock('@shakti/ui', async (original) => {
  const plain = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    ...(await original<typeof Ui>()),
    Dialog: plain,
    DialogContent: plain,
    DialogHeader: plain,
    DialogTitle: plain,
    DialogDescription: plain,
    DialogFooter: plain,
  };
});

// The list of time away, rendered with the catalogue: that of an approved leave is named so, reads
// to the end of its last day and has no Remove, while a scheduler's own keeps it.
const PERSON = '01990000-0000-7000-8000-00000000e501';

const away = (item: Partial<UnavailabilityDto>): UnavailabilityDto => ({
  id: '01990000-0000-7000-8000-00000000e502',
  entityId: 1,
  personId: PERSON,
  startsAt: '2036-04-06T18:30:00.000Z',
  endsAt: '2036-04-08T18:30:00.000Z',
  kind: 'leave',
  note: null,
  createdBy: '01990000-0000-7000-8000-00000000e503',
  createdAt: '2036-03-01T04:00:00.000Z',
  approvedLeave: true,
  ...item,
});

const panel = (item: UnavailabilityDto) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <AwayPanel
        entityId={1}
        items={[item]}
        people={[{ id: PERSON, name: 'Ravi Meena' }]}
        today="2036-04-01"
        onChanged={() => undefined}
      />
    </NextIntlClientProvider>,
  );
const REMOVE = 'aria-label="Remove time away for Ravi Meena"';

describe('the list of time away', () => {
  it('names approved leave, ends it on its last day and offers no Remove', () => {
    const html = panel(away({}));
    expect(html).toContain('>Approved leave</td>');
    expect(html).toContain('>07-04-2036 00:00</time>');
    expect(html).toContain('>08-04-2036 23:59</time>');
    expect(html).not.toContain('09-04-2036');
    expect(html).not.toContain(REMOVE);
  });

  it('keeps the kind and the Remove of time away a scheduler recorded', () => {
    const html = panel(away({ approvedLeave: false, endsAt: '2036-04-08T18:29:00.000Z' }));
    expect(html).toContain('>Leave</td>');
    expect(html).toContain('>08-04-2036 23:59</time>');
    expect(html).toContain(REMOVE);
  });
});

describe('the question before a time away is removed', () => {
  it('reads to the last day of one that ends at midnight', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
        <RemoveDialog
          entityId={1}
          item={away({ approvedLeave: false })}
          person="Ravi Meena"
          onClose={() => undefined}
          onDone={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('Leave from 07-04-2036 00:00 to 08-04-2036 23:59.');
  });
});
