import { DISPATCH_HOLDS, type DispatchListDto, type DispatchRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import type { DispatchView } from '../../screens/dispatch';
import { DispatchList } from './dispatch-list';
import { DispatchTable } from './dispatch-table';
import { DispatchWaits } from './dispatch-waits';

vi.mock('../../actions/dispatch', () => ({ listDispatches: vi.fn() }));

function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const AT = '2030-03-05T10:00:00.000Z';
const row: DispatchRowDto = {
  id: '01990000-0000-7000-8000-00000000d001',
  dispatchNo: 41,
  kind: 'transfer',
  state: 'draft',
  soNo: null,
  customerName: null,
  place: null,
  fromHubName: 'North godown',
  toHubName: 'South godown',
  challanNo: null,
  ewayValidUntil: null,
  createdAt: AT,
} as DispatchRowDto;

const page = (over: Partial<DispatchListDto> = {}): DispatchListDto => ({
  items: [row],
  next: null,
  waiting: 1,
  ...over,
});

const list = (initial: DispatchListDto, view: DispatchView) => (
  <DispatchList initial={initial} entityId={1} view={view}>
    <DispatchTable rows={initial.items} caption={view} empty={en.dispatch.empty[view]} />
  </DispatchList>
);

describe('DispatchList', () => {
  it('says how many wait and offers the next page while there is one', () => {
    const html = render(
      list(page({ waiting: 72, next: { createdAt: AT, id: row.id } }), 'to_pick'),
    );
    expect(html).toContain('72 dispatches wait to be picked, the oldest first.');
    expect(html).toContain(en.common.loadMore);
    expect(html).toContain('Dispatch 41');
  });

  it('offers no next page after the last one, and counts one as one', () => {
    const html = render(list(page(), 'ready'));
    expect(html).toContain('1 dispatch waits to leave.');
    expect(html).not.toContain(en.common.loadMore);
  });

  it('counts nothing for the day’s deliveries or an empty section', () => {
    const delivered = render(list(page({ waiting: null }), 'delivered_today'));
    expect(delivered).not.toMatch(/wait|on the road/);
    const none = render(list(page({ items: [], waiting: 0 }), 'to_pick'));
    expect(none).toContain(en.dispatch.empty.to_pick);
    expect(none).not.toContain('oldest');
  });
});

describe('DispatchWaits', () => {
  it('names each thing missing and who records it', () => {
    const html = render(<DispatchWaits holds={[...DISPATCH_HOLDS]} nothingPicked={false} />);
    expect(html.match(/<li>/g)).toHaveLength(DISPATCH_HOLDS.length);
    for (const hold of DISPATCH_HOLDS) {
      expect(en.dispatch.waits.holds[hold]).toMatch(
        /Accounts|Inventory Manager|Whoever looks after the customer/,
      );
    }
  });

  it('says what to do first when nothing is picked, and nothing when nothing is missing', () => {
    expect(render(<DispatchWaits holds={[]} nothingPicked />)).toContain(
      en.dispatch.waits.nothingPicked,
    );
    expect(render(<DispatchWaits holds={[]} nothingPicked={false} />)).toBe('');
  });
});
