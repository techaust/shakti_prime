import type { ReturnListDto, ReturnRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ReturnList } from './return-list';

vi.mock('../../actions/returns', () => ({ listReturns: vi.fn() }));

function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  );
}

const AT = '2030-03-05T10:00:00.000Z';
const row = {
  id: '01990000-0000-7000-8000-00000000e001',
  returnNo: 12,
  kind: 'customer',
  state: 'draft',
  sourceNo: '41',
  hubName: 'North godown',
  qty: '2.000',
  lineCount: 1,
  createdAt: AT,
} as unknown as ReturnRowDto;

const page = (over: Partial<ReturnListDto> = {}): ReturnListDto => ({
  items: [row],
  next: null,
  waiting: null,
  ...over,
});

describe('ReturnList', () => {
  it('says how many are open and offers the next page while there is one', () => {
    const html = render(
      <ReturnList
        initial={page({ waiting: 63, next: { createdAt: AT, id: row.id } })}
        entityId={1}
        view="open"
      />,
    );
    expect(html).toContain('63 returns are open, the oldest first.');
    expect(html).toContain(en.common.loadMore);
  });

  it('counts nothing that is done, and offers no page after the last', () => {
    const html = render(<ReturnList initial={page()} entityId={1} view="done" />);
    expect(html).not.toMatch(/oldest|is open/);
    expect(html).not.toContain(en.common.loadMore);
  });
});
