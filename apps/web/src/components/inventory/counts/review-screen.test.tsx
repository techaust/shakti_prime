import type { StockCountReviewDto, StockCountReviewLineDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import { ReviewScreen } from './review-screen';

vi.mock('../../../actions/stock-counts', () => ({
  cancelStockCount: vi.fn(),
  postStockCount: vi.fn(),
  recountStockCount: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const words = en.inventory.counts.review;
const id = (n: number) => `01990000-0000-7000-8000-00000000e0${String(n).padStart(2, '0')}`;

function line(over: Partial<StockCountReviewLineDto>): StockCountReviewLineDto {
  return {
    lineId: id(1),
    binId: id(2),
    binCode: 'CA-02',
    itemId: id(3),
    sku: 'PMP-1',
    itemName: 'Pump',
    unit: 'nos',
    serialId: id(4),
    serialNo: 'SP-004',
    expectedAtStart: '0.000',
    movedDuringCount: '0.000',
    expectedAtCount: '0.000',
    firstCount: '1.000',
    recount: null,
    counted: '1.000',
    recountOpen: false,
    variance: '1.000',
    foundFrom: null,
    value: '1250.50',
    postRefusal: null,
    ...over,
  };
}

function render(over: Partial<StockCountReviewDto>): string {
  const review: StockCountReviewDto = {
    count: {
      id: id(9),
      entityId: 1,
      hubId: id(8),
      hubCode: 'GD-1',
      hubName: 'Main godown',
      scope: 'bins',
      binIds: [id(2)],
      itemIds: null,
      state: 'posted',
      startedAt: '2026-11-27T09:00:00.000Z',
      startedBy: id(7),
      startedByName: 'Inventory Manager',
      submittedAt: '2026-11-27T10:00:00.000Z',
      postedAt: '2026-11-27T12:45:00.000Z',
      postNote: 'Month-end count',
      cancelledAt: null,
      cancelReason: null,
    },
    lines: [line({})],
    movements: [],
    moreMovements: false,
    progress: { itemsInBins: 1, toCount: 0, recountOpen: 0 },
    showsValues: true,
    netValue: '1250.50',
    ...over,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ReviewScreen review={review} canCount={false} />
    </NextIntlClientProvider>,
  );
}

const total = words.foundElsewhere.replaceAll("'", '&#x27;');
const from = (inCount: boolean) => ({
  binCode: 'A2',
  hubCode: 'SH-1',
  hubName: 'Roadside shed',
  inCount,
});

describe('a serial the records had in another bin', () => {
  it('is named with its bin and hub, and explained by the net value when that bin was not counted', () => {
    const away = render({ lines: [line({ foundFrom: from(false) })] });
    expect(away).toContain('The records had it in bin A2, Roadside shed.');
    expect(away).toContain(total);
    // Counted too: its own line takes it out of the old bin, so the net value needs no words.
    const counted = render({ lines: [line({ foundFrom: from(true) })] });
    expect(counted).toContain('The records had it in bin A2, Roadside shed.');
    expect(counted).not.toContain(total);
  });

  it('is named to a reader without values, who is told nothing of the total', () => {
    const page = render({
      lines: [line({ foundFrom: from(false), value: null })],
      showsValues: false,
      netValue: null,
    });
    expect(page).toContain('The records had it in bin A2, Roadside shed.');
    expect(page).not.toContain(total);
  });

  it('says nothing on any other line', () => {
    const page = render({});
    expect(page).toContain('SP-004');
    expect(page).not.toContain('The records had it');
    expect(page).not.toContain(total);
  });
});
